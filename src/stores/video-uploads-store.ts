/**
 * Загрузки видео, как в творческой студии YouTube: начатая загрузка живёт здесь,
 * а не в окне, поэтому её не прерывает ни закрытие окна, ни переход по
 * приложению. Окно загрузки (upload-dialog) и плашка «Загрузки» в углу
 * (uploads-panel) показывают одни и те же задачи в оболочке клиента.
 *
 * Задача: (сжатие на компьютере →) загрузка на видеосервер PeerTube → указатель
 * `peertube://host/uuid[/audio]` для поста. «Повторить» продолжает загрузку с
 * места обрыва (транспорт помнит upload_id). У ролика есть обложка: у видео —
 * первый кадр, у звука — та, что сделает сервер, или то, что выбрал человек;
 * сервер получает её, когда ролик загружен.
 *
 * Загрузка принадлежит аккаунту, который её начал: идёт его ключами до конца,
 * даже если аккаунт переключили, но видна и доступна только ему (attach).
 *
 * Пост к ролику пишут в том же окне: текст, теги, настройки. «Опубликовать»
 * можно нажать и во время загрузки — пост уйдёт сам, когда ролик загрузится,
 * даже если окно свернули (publish).
 */

import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { useAuthStore } from '@/blockchain/store/auth-store'

import type { SharePostData } from '@/blockchain/core/actions/post-action'
import { i18n, t } from '@/i18n'
import { queryClient } from '@/query-client'
import { appToast } from '@/services/toast/app-toast'
import { haptic } from '@/helpers/common/haptics'
import { userErrorText } from '@/helpers/common/user-error'
import { trackPendingPost } from '@/features/posts/pending-post'
import { tagsFromText, withTypedTag } from '@/features/posts/post-tags'
import {
  UPLOADING_AUDIO_POINTER,
  UPLOADING_VIDEO_POINTER,
} from '@/features/posts/composer-constants'
import { fitVideoName, titleFromFileName } from '@/services/peertube/peertube-video-service'
import { buildPeertubeSignature, ensurePeertubeToken } from '@/services/peertube/peertube-auth'
import { logger } from '@/services/logger'
import { useModalStore } from './modal-store'
import { createVideoCover, type CoverSource, type VideoCover } from '@/features/media/video-cover'

import {
  defaultDeps,
  transferVideo,
  type JobRuntime,
  type VideoUploadsDeps,
  type UploadAuthor,
  type VideoUploadJob,
  type VideoPostDraft,
} from './video-uploads/transfer'
export type {
  VideoUploadsDeps,
  VideoUploadJob,
  VideoPostDraft,
  VideoUploadStatus,
  VideoUploadResult,
  VideoPostStatus,
} from './video-uploads/transfer'
const log = logger.scope('[video-uploads]')
/** Сколько ждать обложку, прежде чем сказать «Медиастудии», что ролик загружен. */
export const COVER_WAIT_MS = 30_000

const isActive = (job: VideoUploadJob): boolean =>
  job.status === 'compressing' || job.status === 'uploading'

export const useVideoUploadsStore = defineStore('video-uploads', () => {
  /** Загрузки текущего аккаунта. */
  const jobs = ref<VideoUploadJob[]>([])
  /** Загрузки других аккаунтов этого устройства: идут, но не видны. */
  let parked: VideoUploadJob[] = []
  /** Окно загрузки открыто; `dialogJobId` — какая задача в нём (null — выбор файла). */
  const dialogOpen = ref(false)
  const dialogJobId = ref<string | null>(null)
  /** Плашка «Загрузки» свёрнута до заголовка. */
  const panelCollapsed = ref(false)
  /** Плашку закрыли — до следующей загрузки. */
  const panelHidden = ref(false)
  /**
   * Сколько раз ролики на сервере менялись: загрузка дошла вместе с обложкой,
   * дошли новое название или обложка. «Медиастудия» по нему перечитывает список.
   */
  const serverChanges = ref(0)

  const runtime = new Map<string, JobRuntime>()
  let deps: VideoUploadsDeps = defaultDeps()

  const activeJobs = computed(() => jobs.value.filter(isActive))
  const dialogJob = computed(() => jobs.value.find((j) => j.id === dialogJobId.value) ?? null)

  const find = (id: string): VideoUploadJob | undefined =>
    jobs.value.find((j) => j.id === id) ?? parked.find((j) => j.id === id)

  function auth(): UploadAuthor | null {
    const authStore = useAuthStore()
    const keyPair = authStore.getKeyPair
    const address = authStore.getUserAddress
    return keyPair && address ? { keyPair, address } : null
  }

  /** Открыть окно: выбор файла или уже идущая загрузка. */
  function openDialog(jobId: string | null = null): void {
    dialogJobId.value = jobId && find(jobId) ? jobId : null
    dialogOpen.value = true
    deps.prefetchFee(useAuthStore().getUserAddress)
  }

  /** Закрыть окно; идущая загрузка продолжается в плашке. */
  function closeDialog(): void {
    const job = dialogJob.value
    dialogOpen.value = false
    if (job) void commitTitle(job.id)
  }

  /** Начать загрузку файла; null — не вошли (открывается вход). */
  function start(file: File, options: { compress?: boolean } = {}): string | null {
    const author = auth()
    if (!author) {
      useModalStore().openAuthModal('login')
      return null
    }
    const id = `upload_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
    // Длинное имя файла сразу обрезано, как его примет сервер: поле названия
    // длиннее 120 знаков не даёт, а вписанное значение само не укорачивает.
    const fromFile = titleFromFileName(file.name)
    const title = fitVideoName(fromFile) ?? fromFile
    const cover = createCover(author, file.type.startsWith('audio/'))
    jobs.value.unshift({
      id,
      owner: author.address,
      fileName: file.name,
      size: file.size,
      title,
      status: options.compress ? 'compressing' : 'uploading',
      progress: 0,
      compress: !!options.compress,
      waiting: false,
      compressSkipped: null,
      error: '',
      result: null,
      startedAt: Date.now(),
      cover: cover?.state,
      post: {
        message: '',
        tags: [],
        tagInput: '',
        seenTags: [],
        language: i18n.global.locale.value,
        visibility: '0',
        scheduledTime: 0,
      },
      postStatus: 'none',
      postError: '',
    })
    runtime.set(id, { author, file, uploadFile: null, controller: null, serverName: title, cover })
    cover?.begin(file)
    panelHidden.value = false
    run(id)
    return id
  }

  function run(id: string): void {
    const job = find(id)
    const rt = runtime.get(id)
    if (!job || !rt) return
    void transferVideo(job, rt, deps, () => {
      void commitTitle(id)
      void afterCover(rt)
      void sendJobPost(id)
    })
  }

  /** Отменить: сжатие этого видео останавливается, недогруженный файл сервер удаляет. */
  function cancel(id: string): void {
    const rt = runtime.get(id)
    rt?.controller?.abort()
    if (rt) rt.controller = null
    remove(id)
  }

  /** Тот же файл ещё раз: загрузка продолжится с места обрыва. */
  function retry(id: string): void {
    const job = find(id)
    if (!job || job.status !== 'error') return
    run(id)
  }

  /** Убрать законченную или упавшую загрузку из списка. */
  function dismiss(id: string): void {
    const job = find(id)
    if (job && !isActive(job)) remove(id)
  }

  function remove(id: string): void {
    jobs.value = jobs.value.filter((j) => j.id !== id)
    parked = parked.filter((j) => j.id !== id)
    forget(id)
    if (dialogJobId.value === id) dialogJobId.value = null
  }

  function forget(id: string): void {
    runtime.get(id)?.cover?.dispose()
    runtime.delete(id)
  }

  function showPanel(): void {
    panelHidden.value = false
    panelCollapsed.value = false
  }

  /** Скрываем панель. Для повтора после сбоя нужны исходный файл и черновик. */
  function hidePanel(): void {
    jobs.value = jobs.value.filter((job) => job.status !== 'done' || job.postStatus !== 'none')
    for (const id of [...runtime.keys()]) if (!find(id)) forget(id)
    panelHidden.value = jobs.value.length > 0
  }

  /**
   * Сменился аккаунт: видны только его загрузки, загрузки прежнего идут
   * дальше незаметно и вернутся, когда на него переключатся. Окно загрузки
   * прежнего закрывается — в нём были бы его ролик и его кнопка «В пост».
   */
  function attach(address: string | null): void {
    const all = [...jobs.value, ...parked]
    jobs.value = all.filter((j) => j.owner === address)
    parked = all.filter((j) => j.owner !== address)
    if (dialogJobId.value && !jobs.value.some((j) => j.id === dialogJobId.value)) {
      dialogJobId.value = null
      dialogOpen.value = false
    }
    panelHidden.value = false
    // Пост ждал, пока вернутся на аккаунт, загрузивший ролик.
    for (const job of jobs.value) void sendJobPost(job.id)
  }

  /** Аккаунт ушёл с устройства: его загрузки отменяются, ключей больше нет. */
  function forgetAccount(address: string | null): void {
    for (const job of [...jobs.value, ...parked]) {
      if (address === null || job.owner === address) cancel(job.id)
    }
  }

  function setTitle(id: string, title: string): void {
    const job = find(id)
    if (job) job.title = title
  }

  /** Видео уже на сервере под другим именем — переименовать (без шума при сбое). */
  async function commitTitle(id: string): Promise<void> {
    const job = find(id)
    const rt = runtime.get(id)
    // Слишком короткое название сервер не примет — остаётся прежнее.
    const title = fitVideoName(job?.title)
    if (!job || !rt || job.status !== 'done' || !job.result || !title || title === rt.serverName)
      return
    const { author } = rt
    const { host, uuid } = job.result
    try {
      const signature = buildPeertubeSignature(author.keyPair, author.address)
      const token = await ensurePeertubeToken({ host, address: author.address, signature })
      await deps.rename({ host, id: uuid, name: title, accessToken: token.access_token })
      rt.serverName = title
      serverChanges.value++
    } catch (e) {
      log.warn('rename failed', e)
    }
  }

  function createCover(author: UploadAuthor, audio: boolean): VideoCover {
    return createVideoCover(
      {
        firstFrame: (file) => deps.firstFrame(file),
        save: async ({ host, uuid }, image) => {
          await deps.saveCover({ host, uuid, image, ...author })
        },
        serverCover: ({ host, uuid }) => deps.serverCover({ host, id: uuid }),
      },
      { audio }
    )
  }

  /** Исходный файл: из него выбирают кадр обложки. */
  function fileOf(id: string): File | null {
    return runtime.get(id)?.file ?? null
  }

  /** Новая обложка: сервер получит её сразу, если видео уже загружено. */
  function setCover(id: string, image: Blob, source: CoverSource, time = 0): void {
    const rt = runtime.get(id)
    rt?.cover?.set(image, source, time)
    if (rt && find(id)?.status === 'done') void afterCover(rt)
  }

  function retryCover(id: string): void {
    const rt = runtime.get(id)
    if (rt?.cover?.state.status !== 'error') return
    rt.cover.retry()
    void afterCover(rt)
  }

  /**
   * Обложка дошла до сервера (или не смогла) — ролик на сервере изменился.
   * Раньше не говорим: получив обложку, сервер удаляет миниатюру, которую
   * сделал сам, и список, прочитанный до этого, показал бы её или пустое
   * место вместо выбранной картинки. Зависший запрос ждём не дольше
   * COVER_WAIT_MS — ролик в списке важнее.
   */
  async function afterCover(rt: JobRuntime): Promise<void> {
    await settleCover(rt)
    serverChanges.value++
  }

  /** Обложка дошла до сервера или не смогла; зависший запрос — не дольше COVER_WAIT_MS. */
  async function settleCover(rt: JobRuntime): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      rt.cover?.flush(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, COVER_WAIT_MS)
      }),
    ])
    clearTimeout(timer)
  }

  /** Дождаться, пока обложка дойдёт до сервера (перед постом). */
  async function commitCover(id: string): Promise<void> {
    await runtime.get(id)?.cover?.flush()
  }

  /** Поправить пост к ролику: текст, теги, настройки. */
  function updatePost(id: string, patch: Partial<VideoPostDraft>): void {
    const job = find(id)
    if (job && job.postStatus !== 'sending') Object.assign(job.post, patch)
  }

  /**
   * Пост к ролику в виде для сети. Пока ролик грузится, вместо указателя —
   * заглушка: по ней пост проверяется как видео или звук (заголовок обязателен).
   */
  function postFor(id: string): SharePostData | null {
    const job = find(id)
    if (!job) return null
    const { post } = job
    // Пробным аккаунтам видимость не ограничить — как в окне поста.
    const trial = useAuthStore().getUserState?.trial === true
    const settings: SharePostData['settings'] = { f: trial ? '0' : post.visibility }
    if (post.scheduledTime > 1) settings.t = post.scheduledTime
    const audio = runtime.get(id)?.file.type.startsWith('audio/') ?? false
    return {
      message: post.message.trim(),
      caption: job.title.trim(),
      url: job.result?.pointer ?? (audio ? UPLOADING_AUDIO_POINTER : UPLOADING_VIDEO_POINTER),
      // С хэштегом, на котором в тексте стоит курсор, и со словом в поле тегов.
      tags: withTypedTag(
        tagsFromText({ tags: post.tags, seen: post.seenTags }, post.message, post.message, null)
          .tags,
        post.tagInput
      ),
      images: [],
      language: post.language,
      settings,
    }
  }

  /**
   * «Опубликовать»: ролик загружен — пост уходит сразу, иначе — как только
   * загрузится, хоть окно и свернули. Не ушёл — «Опубликовать» ещё раз.
   */
  function publish(id: string): void {
    const job = find(id)
    if (!job || job.postStatus === 'sending') return
    job.postStatus = 'waiting'
    job.postError = ''
    void sendJobPost(id)
  }

  /** Передумали, пока ролик грузится: он загрузится, пост — нет. */
  function cancelPublish(id: string): void {
    const job = find(id)
    if (job?.postStatus === 'waiting') job.postStatus = 'none'
  }

  async function sendJobPost(id: string): Promise<void> {
    const job = find(id)
    const rt = runtime.get(id)
    if (!job || !rt || job.postStatus !== 'waiting' || job.status !== 'done' || !job.result) return
    // Пост — от имени аккаунта, загрузившего ролик: выбран другой — ждём (attach).
    if (useAuthStore().getUserAddress !== job.owner) return
    job.postStatus = 'sending'
    try {
      // Название и обложка — на сервер раньше поста: в ленте сразу они.
      await Promise.all([commitTitle(id), settleCover(rt)])
      // Пока сохранялась обложка, могли выйти или выбрать другой аккаунт.
      if (runtime.get(id) !== rt) return
      if (useAuthStore().getUserAddress !== job.owner) {
        job.postStatus = 'waiting'
        return
      }
      const post = postFor(id)!
      const txid = await deps.send(post)
      if (useAuthStore().getUserAddress !== job.owner) {
        remove(id)
        return
      }
      trackPendingPost(post, txid)
      haptic('small')
      appToast.success({ message: t('postMsg.publishSuccess') })
      void queryClient.invalidateQueries({ queryKey: ['feed'] })
      if (dialogJobId.value === id) dialogOpen.value = false
      remove(id)
    } catch (error) {
      log.warn('post failed', error)
      job.postStatus = 'error'
      // Сетевой сбой — словами («Сеть Bastyon не отвечает…»), а не строкой
      // «All RPC servers failed. Last error: …»: она остаётся в журнале.
      job.postError = userErrorText(error, t('postMsg.errSendFailed'))
      if (useAuthStore().getUserAddress === job.owner)
        appToast.error({ message: t('videoStudio.postFailed'), description: job.postError })
    }
  }

  /** Подмена шагов — только для тестов. */
  function setDepsForTests(next: Partial<VideoUploadsDeps>): void {
    deps = { ...defaultDeps(), ...next }
  }

  return {
    jobs,
    activeJobs,
    // Перезапуск оборвет также загрузки предыдущего аккаунта.
    hasUnfinishedJobs: () =>
      [...jobs.value, ...parked].some((job) => job.status !== 'done' || job.postStatus !== 'none'),
    dialogOpen,
    dialogJobId,
    dialogJob,
    panelCollapsed,
    panelHidden,
    serverChanges,
    openDialog,
    closeDialog,
    start,
    cancel,
    retry,
    dismiss,
    hidePanel,
    showPanel,
    attach,
    forgetAccount,
    setTitle,
    commitTitle,
    fileOf,
    setCover,
    retryCover,
    commitCover,
    updatePost,
    postFor,
    publish,
    cancelPublish,
    setDepsForTests,
  }
})

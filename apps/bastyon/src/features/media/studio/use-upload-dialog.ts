import { useTemplateRef, computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { bcp47 } from '@/i18n'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { appToast } from '@/services/toast/app-toast'
import { formatFileSize } from '@/helpers/common/format-file-size'
import { isTauri } from '@/helpers/common/runtime-environment'

import { postSettingsSummary } from '@/features/posts/composer/post-settings-summary'
import { tagsFromText, withTypedTag } from '@/features/posts/post-tags'
import { validatePost } from '@/features/posts/validate-post'
import { MAX_VIDEO_SIZE_BYTES } from '@/services/peertube/peertube-validation'
import { useVideoUploadsStore, type VideoUploadJob } from '@/stores/video-uploads-store'
import { useCompressionModuleStore } from '@/stores/compression-module-store'
import { usePaidSubscriptionsStore } from '@/stores/paid-subscriptions-store'

export function useUploadDialog() {
  const { t, locale } = useI18n()
  const store = useVideoUploadsStore()
  const authStore = useAuthStore()

  const job = computed<VideoUploadJob | null>(() => store.dialogJob)
  const active = computed(
    () => job.value?.status === 'compressing' || job.value?.status === 'uploading'
  )
  /** Исходный файл задачи: из него выбирают кадр обложки. */
  const coverFile = computed(() => (job.value ? store.fileOf(job.value.id) : null))
  /** Пост уходит: форма заблокирована. */
  const sending = computed(() => job.value?.postStatus === 'sending')

  /** Чего не хватает посту; пока ролик грузится — проверяем его как видео. */
  const validationError = computed(() => {
    const post = job.value ? store.postFor(job.value.id) : null
    return post ? validatePost(post) : null
  })
  const canPublish = computed(() => !sending.value && validationError.value === null)

  const postHint = computed<string>(() => {
    const current = job.value
    if (!current) return ''
    switch (current.postStatus) {
      case 'waiting':
        return t('videoStudio.postWaiting')
      case 'sending':
        return t('videoStudio.postSending')
      case 'error':
        return t('videoStudio.postFailedReason', { error: current.postError })
      default:
        return validationError.value ? t(`postMsg.validation.${validationError.value}`) : ''
    }
  })

  // ── Настройки поста: видимость, язык, время ─────────────────────────────
  const settingsOpen = ref(false)
  const settingsSummary = computed<string>(() =>
    job.value ? postSettingsSummary(job.value.post, locale.value) : ''
  )
  /** Пробным аккаунтам видимость не ограничить — как в окне поста. */
  const isTrial = computed(() => authStore.getUserState?.trial === true)
  const paidSubscriptions = usePaidSubscriptionsStore()
  /** «Платным подписчикам» — только у автора с ценой подписки; цену спрашиваем, когда открыли настройки. */
  const paidAvailable = computed(() => {
    const address = authStore.getUserAddress
    return !!address && (paidSubscriptions.priceOf(address) ?? 0) > 0
  })
  watch(settingsOpen, (open) => {
    const address = authStore.getUserAddress
    if (open && address) void paidSubscriptions.ensurePrice(address)
  })

  const desktop = isTauri()
  /** Чем сжимать: модуль сжатия или FFmpeg из системы. */
  const compression = useCompressionModuleStore()
  /** Сжимать по умолчанию: раньше окно на этой кнопке только это и делало. */
  const compress = ref(true)
  const dragging = ref(false)
  const fileInput = useTemplateRef<HTMLInputElement>('fileInput')

  // Единицы (КБ/МБ/ГБ) — из словаря текущего языка.
  const maxSize = computed(() => formatFileSize(MAX_VIDEO_SIZE_BYTES))
  const moduleSize = computed(() => formatFileSize(compression.size))

  onMounted(() => {
    if (desktop) void compression.refresh()
  })

  const percent = (value: number): string =>
    new Intl.NumberFormat(bcp47(locale.value), { style: 'percent' }).format(value / 100)

  const statusText = computed<string>(() => {
    const current = job.value
    if (!current) return ''
    switch (current.status) {
      case 'compressing':
        return current.waiting
          ? t('videoStudio.statusQueued')
          : t('videoStudio.statusCompressing', { percent: percent(current.progress) })
      case 'uploading':
        return t('videoStudio.statusUploading', { percent: percent(current.progress) })
      case 'done':
        return current.result?.isAudio
          ? t('videoStudio.statusDoneAudio')
          : t('videoStudio.statusDone')
      default:
        return current.error
    }
  })

  function pick(): void {
    fileInput.value?.click()
  }

  function startWith(file: File | undefined): void {
    if (!file) return
    const video = file.type.startsWith('video/')
    const id = store.start(file, { compress: !!compression.available && compress.value && video })
    if (id) store.openDialog(id)
  }

  function onPicked(event: Event): void {
    const input = event.target as HTMLInputElement
    startWith(input.files?.[0])
    input.value = ''
  }

  function onDrop(event: DragEvent): void {
    dragging.value = false
    startWith(event.dataTransfer?.files?.[0])
  }

  // ── Теги поста ───────────────────────────────────────────────────────────
  function addTag(raw: string): void {
    const current = job.value
    if (!current) return
    const tags = withTypedTag(current.post.tags, raw)
    if (tags.length > current.post.tags.length) store.updatePost(current.id, { tags, tagInput: '' })
  }

  /** Новые хэштеги текста — в теги, как в окне поста. */
  function setText(text: string, caret: number | null): void {
    const current = job.value
    if (!current) return
    const { message, tags, seenTags } = current.post
    const next = tagsFromText({ tags, seen: seenTags }, text, message, caret)
    store.updatePost(current.id, { message: text, tags: next.tags, seenTags: next.seen })
  }

  function onText(text: string): void {
    // Поле отдаёт только текст: где курсор — знает само поле.
    const el = document.activeElement
    setText(text, el instanceof HTMLTextAreaElement ? el.selectionStart : null)
  }

  /** Ушли из текста или публикуют — хэштег под курсором тоже тег. */
  function addTextTags(): void {
    if (job.value) setText(job.value.post.message, null)
  }

  function removeTag(tag: string): void {
    const current = job.value
    if (current) store.updatePost(current.id, { tags: current.post.tags.filter((x) => x !== tag) })
  }

  /** Backspace в пустом поле тега убирает последний тег. */
  function removeLastTag(): void {
    const current = job.value
    if (current && !current.post.tagInput && current.post.tags.length) {
      store.updatePost(current.id, { tags: current.post.tags.slice(0, -1) })
    }
  }

  /**
   * «Опубликовать». Ролик загружен — пост уходит сразу (окно закроется, когда
   * уйдёт). Ещё грузится — окно сворачивается, а пост уйдёт сам, когда ролик
   * загрузится: второй раз нажимать не нужно.
   */
  function publish(): void {
    const current = job.value
    if (!current || !canPublish.value) return
    addTextTags()
    addTag(current.post.tagInput)
    const uploading = current.status !== 'done'
    store.publish(current.id)
    if (!uploading) return
    appToast.info({ message: t('videoStudio.postQueued') })
    store.closeDialog()
  }

  return {
    t,
    store,
    job,
    active,
    coverFile,
    sending,
    canPublish,
    postHint,
    settingsOpen,
    settingsSummary,
    isTrial,
    paidAvailable,
    desktop,
    compression,
    compress,
    dragging,
    maxSize,
    moduleSize,
    percent,
    statusText,
    pick,
    onPicked,
    onDrop,
    addTag,
    onText,
    addTextTags,
    removeTag,
    removeLastTag,
    publish,
  }
}

import { computed, ref, type Ref } from 'vue'
import type { ComposerSource } from '../composer-source'
import { useAuthStore } from '@/blockchain'
import { isAudioPointer, parsePostAudios, type PostAudio } from '@/helpers/content/post-audios'
import { useModalStore } from '@/stores'
import { firstLinkUrl, firstVideoUrl, parseVideoUrl } from '@/helpers/common/video-embed-url'
import { useComposerAudios } from './use-composer-audios'
import {
  UPLOADING_AUDIO_POINTER,
  UPLOADING_VIDEO_POINTER,
} from '@/features/posts/composer-constants'

interface MediaOptions {
  isEdit: boolean
  isRepost?: boolean
  source?: ComposerSource | null
  message: Ref<string>
  articleMode: Ref<boolean>
  caption: Ref<string>
}

export function useComposerMedia(options: MediaOptions) {
  const { isEdit, message, articleMode, caption } = options
  const authStore = useAuthStore()
  const modalStore = useModalStore()
  const owner = authStore.getUserAddress
  // При правке сохраняем исходную ссылку. У загруженного файла приоритет
  // перед ссылкой из текста, аудиозаписи хранятся отдельно в audios.
  const uploadedVideoUrl = ref('')

  /** Ключи для входа на видеосервер; null — не вошёл. */
  const videoAuth = () => {
    const keyPair = authStore.getKeyPair
    const address = authStore.getUserAddress
    return keyPair && address && address === owner ? { keyPair, address } : null
  }
  const requireLogin = (): void => {
    modalStore.openAuthModal('login')
  }

  /** Записи аудио-поста: одна или несколько (аудиокнига, альбом). */
  const audios = useComposerAudios({
    getAuth: videoAuth,
    onAuthRequired: requireLogin,
    // Запись одна — её название годится в заголовок; главе книги — нет.
    onFirstUploaded: (title) => {
      if (!caption.value.trim() && audios.items.value.length === 1) caption.value = title
    },
  })
  /** Своё вложение, которое уже на сервере: звук — в список записей, видео — в ссылку. */
  const attachUploaded = (pointer: string, list: PostAudio[] = []): void => {
    if (!isAudioPointer(pointer)) {
      uploadedVideoUrl.value = pointer
      return
    }
    const known = list.length ? list : parsePostAudios(options.source?.settings?.audios, pointer)
    audios.restore(known.length ? known : [{ url: pointer, title: '', duration: null }])
  }

  /** Видео-ссылка, авто-найденная в тексте поста (youtube/vimeo/peertube). */
  // Репост с PeerTube-ссылкой остается постом. Видеотранзакция не может быть репостом.
  const videoUrl = computed(() => {
    if (articleMode.value) return ''
    const url = firstVideoUrl(message.value)
    return options.isRepost && /^peertube:\/\//i.test(url) ? '' : url
  })
  /** Эффективный url видео: загруженный указатель приоритетнее авто-ссылки из текста. */
  const effectiveVideoUrl = computed(
    () => audios.firstUrl.value || uploadedVideoUrl.value || videoUrl.value
  )
  const parsedVideo = computed(() => parseVideoUrl(effectiveVideoUrl.value))

  /** Своё видео грузится прямо сейчас: указателя ещё нет; «Опубликовать» дождётся его. */
  const videoUploading = ref(false)
  const setVideoUploading = (active: boolean): void => {
    videoUploading.value = active
  }

  /** Ссылка, которую автор убрал крестиком на карточке: её в `u` не кладём. */
  const dismissedLinkUrl = ref('')
  /** Обычная веб-ссылка из текста (как `linksFromText` старого клиента), если видео нет. */
  const textLinkUrl = computed(() => {
    if (articleMode.value) return ''
    const link = firstLinkUrl(message.value)
    return link && link !== dismissedLinkUrl.value ? link : ''
  })
  /** `u` поста: видео (загруженное или из текста), иначе обычная ссылка. */
  const postUrl = computed(() => effectiveVideoUrl.value || textLinkUrl.value)
  /** Ссылка под карточку превью: `u`, если это не видео (у видео свой плеер). */
  const linkPreviewUrl = computed(() =>
    postUrl.value && !parseVideoUrl(postUrl.value).kind ? postUrl.value : ''
  )
  /** Крестик на карточке: ссылка остаётся в тексте, но в пост не прикрепляется. */
  const dismissLinkPreview = (): void => {
    dismissedLinkUrl.value = linkPreviewUrl.value
    // При правке `u` оригинала лежит в uploadedVideoUrl (V36) — убираем и оттуда.
    if (uploadedVideoUrl.value === linkPreviewUrl.value) uploadedVideoUrl.value = ''
  }
  /** Своё видео ещё грузится: указателя нет, но пост уже с роликом. */
  const videoPending = computed(() => videoUploading.value && !uploadedVideoUrl.value)
  /** Первая запись ещё грузится: пост уже аудио. */
  const audioPending = computed(() => audios.items.value.length > 0 && !audios.firstUrl.value)
  /** В посте звук — своё название и подсказки. */
  const isAudioPost = computed(() => audios.items.value.length > 0)
  /** Файлы грузятся или обложка ещё не на сервере. */
  const mediaBusy = computed(() => videoUploading.value || audios.busy.value)
  /**
   * peertube-видео/аудио требуют заголовок (caption) — показываем поле title.
   * И пока своё видео грузится: заголовок пишут, не дожидаясь загрузки.
   */
  const needsCaption = computed(
    () =>
      parsedVideo.value.kind === 'peertube' ||
      parsedVideo.value.kind === 'audio' ||
      videoPending.value ||
      audioPending.value
  )

  /** Аплоадер вызывает после успешной загрузки: подставить указатель в пост. */
  const setUploadedVideoUrl = (pointer: string): void => {
    uploadedVideoUrl.value = pointer || ''
  }
  const clearUploadedVideoUrl = (): void => {
    uploadedVideoUrl.value = ''
  }

  /** Видео загружено из композера (а не пришло с правкой): у него своя панель. */
  const hasUploadedVideo = computed(() => !isEdit && !!uploadedVideoUrl.value)
  /** Загрузка закончилась: указатель — в `u`, имя файла — заготовка заголовка. */
  const onVideoUploaded = (video: { pointer: string; title: string }): void => {
    setUploadedVideoUrl(video.pointer)
    if (!caption.value.trim()) caption.value = video.title
  }
  /** Вместо ссылки, пока файл грузится: пост проверяется как видео или звук. */
  const pendingPointer = computed(() => {
    if (audioPending.value) return UPLOADING_AUDIO_POINTER
    return videoPending.value ? UPLOADING_VIDEO_POINTER : undefined
  })

  return {
    uploadedVideoUrl,
    videoAuth,
    requireLogin,
    audios,
    attachUploaded,
    parsedVideo,
    videoUploading,
    setVideoUploading,
    dismissedLinkUrl,
    postUrl,
    linkPreviewUrl,
    dismissLinkPreview,
    isAudioPost,
    mediaBusy,
    needsCaption,
    setUploadedVideoUrl,
    clearUploadedVideoUrl,
    hasUploadedVideo,
    onVideoUploaded,
    pendingPointer,
  }
}

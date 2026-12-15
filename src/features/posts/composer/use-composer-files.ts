import { useTemplateRef, computed, ref } from 'vue'
import { t } from '@/i18n'
import { appToast } from '@/services/toast/app-toast'
import { COMPOSER_IMAGE_DRAG } from '../composer-constants'
import { asAudioFile } from './audio-file'
import type { PostComposer } from './use-post-composer'

export function imageFiles(data: { files: FileList | null } | null | undefined): File[] {
  return Array.from(data?.files ?? []).filter((file) => file.type.startsWith('image/'))
}

export function useComposerFiles(composer: PostComposer, allowRepostImages = false) {
  const {
    isRepost,
    isEdit,
    articleMode,
    audios,
    images,
    imagesFull,
    imagesBusy,
    videoUploading,
    hasUploadedVideo,
    isAudioPost,
    submitting,
    addImageFiles,
    replaceImage,
  } = composer
  // В расширенном репосте допустимы фото. Своё видео и опрос при
  // правке опубликованного поста — тоже нет. Картинки и видео вместе не живут.
  const canAttachImages = computed(() => (!isRepost || allowRepostImages) && !articleMode.value)
  const canAttachVideo = computed(() => !isRepost && !isEdit && !articleMode.value)
  /** Записи можно менять и при правке опубликованного поста — если он и был звуком. */
  const canAttachAudio = computed(() => !isRepost && !articleMode.value)
  const {
    items: audioItems,
    cover: audioCover,
    full: audioFull,
    uploading: audioUploading,
  } = audios

  const canPoll = computed(() => !isRepost && !isEdit && !articleMode.value)
  const canAddImages = computed(
    () =>
      canAttachImages.value &&
      !imagesFull.value &&
      !videoUploading.value &&
      !hasUploadedVideo.value &&
      !isAudioPost.value
  )
  const canAddVideo = computed(
    () =>
      canAttachVideo.value &&
      !imagesBusy.value &&
      !images.value.length &&
      !videoUploading.value &&
      !hasUploadedVideo.value &&
      !isAudioPost.value
  )

  const imagesInputRef = ref<HTMLInputElement | null>(null)
  const videoInputRef = ref<HTMLInputElement | null>(null)
  const videoRef = useTemplateRef<{ start: (file: File) => Promise<void> }>('videoRef')

  function onImagesPicked(event: Event): void {
    const input = event.target as HTMLInputElement
    if (input.files?.length) addImageFiles(Array.from(input.files))
    input.value = '' // тот же файл можно выбрать снова
  }

  function onPaste(event: Event): void {
    const files = imageFiles(
      (event as Event & { clipboardData?: DataTransfer | null }).clipboardData
    )
    if (!files.length || !canAddImages.value || submitting.value) return
    event.preventDefault()
    addImageFiles(files)
  }

  /**
   * Своя картинка, которую тянут для смены порядка: файлом она не считается,
   * хотя браузер и кладёт её в dataTransfer как файл.
   */
  function isOwnImageDrag(event: DragEvent): boolean {
    return !!event.dataTransfer?.types.includes(COMPOSER_IMAGE_DRAG)
  }

  // Статья ловит перетаскивание сама (картинка встаёт в текст), пост — здесь.
  // Во время публикации окно бросок не принимает — и курсор это показывает.
  function onDragOver(event: DragEvent): void {
    if (
      !articleMode.value &&
      canAddImages.value &&
      !submitting.value &&
      !isOwnImageDrag(event) &&
      event.dataTransfer?.types.includes('Files')
    ) {
      event.preventDefault()
    }
  }

  function onDrop(event: DragEvent): void {
    if (articleMode.value) return
    if (isOwnImageDrag(event)) {
      event.preventDefault()
      return
    }
    const files = imageFiles(event.dataTransfer)
    if (!files.length) return
    event.preventDefault()
    if (canAddImages.value && !submitting.value) addImageFiles(files)
  }

  function onVideoPicked(event: Event): void {
    const input = event.target as HTMLInputElement
    const picked = Array.from(input.files ?? [])
    input.value = ''
    if (!picked.length) return
    // Звук — списком: файлов бывает несколько. Видео в посте одно.
    if (picked.some(asAudioFile)) addAudioFiles(picked)
    else void videoRef.value?.start(picked[0]!)
  }

  /** Выбранные записи; не звук пропускаем и говорим об этом. */
  function addAudioFiles(picked: File[]): void {
    const list = picked.map(asAudioFile).filter((file): file is File => !!file)
    if (list.length < picked.length) appToast.info({ message: t('postComposer.audioOnly') })
    if (list.length) audios.add(list)
  }
  const onEditImage = (payload: { id: string; base64: string }): void => {
    replaceImage(payload.id, payload.base64)
  }

  return {
    canAttachImages,
    canAttachVideo,
    canAttachAudio,
    canPoll,
    canAddImages,
    canAddVideo,
    audioItems,
    audioCover,
    audioFull,
    audioUploading,
    imagesInputRef,
    videoInputRef,
    onImagesPicked,
    onPaste,
    onDragOver,
    onDrop,
    onVideoPicked,
    addAudioFiles,
    onEditImage,
  }
}

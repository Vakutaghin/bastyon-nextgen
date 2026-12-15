import { useTemplateRef, computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDuration } from '@/services/video-uploader/utils/video-formatter'
import type { CoverSource, VideoCoverState } from '@/features/media/video-cover'
import {
  canCaptureFrames,
  coverFromImage,
  drawFrame,
  frameSeekTimeout,
  isRemoteFrames,
  openFrameSource,
  seekTo,
  stripTimes,
  STRIP_MAX_SIDE,
  type FrameInput,
  type FrameSource,
} from '@/features/media/video-frames'
/** Кадров в ленте выбора. */
const STRIP_FRAMES = 8
/** Шаг ползунка с клавиатуры, с. */
const STEP = 0.1

export interface CoverPickerProps {
  /** Выбранный файл или ссылка на файл ролика на видеосервере; null — кадров нет. */
  media: FrameInput | null
  cover: VideoCoverState
  disabled?: boolean
  /** upload — ролик загружается; edit — уже на сервере («Медиастудия»). */
  mode?: 'upload' | 'edit'
  /** Формат ролика, если кадров нет: под него обрежется своя картинка. */
  aspect?: number | null
  /** Почему кадров нет, если причина не в самом файле (например, Tor). */
  noFramesText?: string
}
export interface CoverPickerEvents {
  (e: 'pick', image: Blob, source: CoverSource, time: number): void
  (e: 'retry'): void
}
export function useCoverPicker(props: CoverPickerProps, emit: CoverPickerEvents) {
  const { t } = useI18n()

  const canDraw = canCaptureFrames()
  const media = props.media
  /** У звука кадров нет — файл не открываем. */
  const opensFrames = canDraw && !props.cover.audio && !!media
  const previewUrl =
    !opensFrames || !media ? '' : isRemoteFrames(media) ? media : URL.createObjectURL(media)
  const ownsPreviewUrl = !!media && !isRemoteFrames(media) && !!previewUrl
  const previewRef = useTemplateRef<HTMLVideoElement>('previewRef')
  const source = shallowRef<FrameSource | null>(null)
  const frames = ref<string[]>([])
  const duration = ref(0)
  const loading = ref(opensFrames)
  const unsupported = ref(!canDraw || !media)
  const time = ref(props.cover.time)
  const scrubbing = ref(false)
  const capturing = ref(false)
  const imageError = ref(false)
  let unmounted = false

  const sourceText = computed<string>(() => {
    switch (props.cover.source) {
      case 'first':
        return t('videoCover.sourceFirst')
      case 'frame':
        return t('videoCover.sourceFrame', { time: formatDuration(props.cover.time) })
      case 'image':
        return t('videoCover.sourceImage')
      case 'server':
        return t('videoCover.sourceServer')
      case 'current':
        return t('videoCover.sourceCurrent')
      default:
        return ''
    }
  })

  const hintText = computed<string>(() => {
    if (props.mode === 'edit')
      return props.cover.audio ? t('videoCover.hintAudioEdit') : t('videoCover.hintEdit')
    return props.cover.audio ? t('videoCover.hintAudio') : t('videoCover.hint')
  })

  const emptyText = computed<string>(() => {
    if (props.cover.audio) return t('videoCover.audioServerPicks')
    return loading.value ? t('videoCover.loading') : t('videoCover.serverPicks')
  })

  const statusError = computed(() => imageError.value || props.cover.status === 'error')

  const statusText = computed<string>(() => {
    if (imageError.value) return t('videoCover.imageFailed')
    switch (props.cover.status) {
      case 'pending':
        return t('videoCover.pending')
      case 'saving':
        return t('videoCover.saving')
      case 'saved':
        return t('videoCover.saved')
      case 'error':
        return t('videoCover.saveFailed')
      default:
        return ''
    }
  })

  onMounted(async () => {
    if (!opensFrames || !media) return
    const opened = await openFrameSource(media)
    if (unmounted) {
      opened?.close()
      return
    }
    loading.value = false
    if (!opened) {
      unsupported.value = true
      return
    }
    source.value = opened
    duration.value = opened.duration
    if (!opened.duration) return
    const times = stripTimes(opened.duration, STRIP_FRAMES)
    frames.value = times.map(() => '')
    for (const [index, at] of times.entries()) {
      const frame = await opened.frameAt(at, STRIP_MAX_SIDE).catch(() => null)
      if (unmounted) return
      if (frame) frames.value[index] = URL.createObjectURL(frame)
    }
  })

  onBeforeUnmount(() => {
    unmounted = true
    source.value?.close()
    for (const frame of frames.value) if (frame) URL.revokeObjectURL(frame)
    if (ownsPreviewUrl) URL.revokeObjectURL(previewUrl)
  })

  function onScrub(event: Event): void {
    time.value = Number((event.target as HTMLInputElement).value)
    imageError.value = false
    scrubbing.value = true
    const video = previewRef.value
    if (video) video.currentTime = time.value
  }

  async function onPickFrame(event: Event): Promise<void> {
    const at = Number((event.target as HTMLInputElement).value)
    time.value = at
    const video = previewRef.value
    if (!video) return
    capturing.value = true
    try {
      await seekTo(video, at, media ? frameSeekTimeout(media) : undefined)
      const frame = await drawFrame(video)
      if (!unmounted) emit('pick', frame, at < STEP ? 'first' : 'frame', at)
    } catch {
      // Кадр не снялся — обложка остаётся прежней.
    } finally {
      capturing.value = false
      scrubbing.value = false
    }
  }

  async function onPickImage(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement
    const picked = input.files?.[0]
    input.value = ''
    if (!picked) return
    imageError.value = false
    // Картинку звука не режем: кадра, под который подгонять, нет.
    const aspect = props.cover.audio
      ? null
      : source.value
        ? source.value.width / source.value.height
        : (props.aspect ?? null)
    try {
      const image = await coverFromImage(picked, aspect)
      if (!unmounted) emit('pick', image, 'image', time.value)
    } catch {
      imageError.value = true
    }
  }

  return {
    previewUrl,
    scrubbing,
    sourceText,
    hintText,
    emptyText,
    duration,
    frames,
    STEP,
    time,
    capturing,
    unsupported,
    statusText,
    statusError,
    onPickImage,
    onScrub,
    onPickFrame,
  }
}

// Пропорции ролика (`aspect`) — для рамки плеера: вертикальный ролик в рамке
// 16:9 выходил узкой полосой посередине. Точнее всего — по самому ролику,
// до запуска — из описания на сервере, у старых роликов — по обложке.

import { computed, ref, type Ref } from 'vue'

import { getVideoPosterFromUrl } from '@/helpers/api/peertube-url'
import { resolveVideoElement } from './utils'

/**
 * Известные пропорции роликов: плеер, смонтированный заново (лента вернулась
 * к посту), сразу строит нужную рамку, а не 16:9 до ответа сервера.
 */
const knownAspect = new Map<string, number>()

export function useVideoThumbnail(
  videoElement: Ref<HTMLVideoElement | null>,
  videoUrl: Ref<string>,
  refreshMetadata: () => void
) {
  const thumbnailUrl = ref<string | null>(null)
  const isThumbnailLoaded = ref(false)
  const thumbnailAspectRatio = ref<number | null>(null)
  const videoAspectRatio = ref<number | null>(null)
  /** Пропорции из описания ролика на сервере. */
  const serverAspect = ref<number | null>(null)

  /** Ширина к высоте: по ролику, по описанию, по обложке; `null` — неизвестно. */
  const aspect = computed<number | null>(() => {
    return (
      videoAspectRatio.value ??
      serverAspect.value ??
      thumbnailAspectRatio.value ??
      knownAspect.get(videoUrl.value) ??
      null
    )
  })

  function remember(ratio: number): void {
    if (Number.isFinite(ratio) && ratio > 0) knownAspect.set(videoUrl.value, ratio)
  }

  function loadThumbnail(): void {
    serverAspect.value = null
    thumbnailAspectRatio.value = null
    videoAspectRatio.value = null
    const url = videoUrl.value
    getVideoPosterFromUrl(url)
      .then((poster) => {
        if (url !== videoUrl.value) return
        thumbnailUrl.value = poster.url
        serverAspect.value = poster.aspectRatio
        if (poster.aspectRatio) remember(poster.aspectRatio)
      })
      .catch(() => {
        // Превью не критично: невалидный URL / PeerTube 5xx — просто
        // показываем плеер без превью, не засоряя консоль.
        if (url === videoUrl.value) thumbnailUrl.value = null
      })
  }

  function handleThumbnailLoad(e: Event): void {
    isThumbnailLoaded.value = true

    const img = e.target as HTMLImageElement
    if (img.naturalWidth && img.naturalHeight) {
      const aspectRatio = img.naturalWidth / img.naturalHeight
      thumbnailAspectRatio.value = aspectRatio
      if (!serverAspect.value) remember(aspectRatio)
    }
  }

  function handleThumbnailError(): void {
    isThumbnailLoaded.value = true
  }

  function handleVideoMetadata(): void {
    const video = resolveVideoElement(videoElement)
    if (!video) return

    // Длительность стала известна — обновим media session, чтобы scrubber
    // на lock screen / в notification получил корректный диапазон.
    refreshMetadata()

    const videoWidth = video.videoWidth
    const videoHeight = video.videoHeight
    if (videoWidth === 0 || videoHeight === 0) return

    const aspectRatio = videoWidth / videoHeight
    videoAspectRatio.value = aspectRatio
    remember(aspectRatio)
  }

  return {
    thumbnailUrl,
    isThumbnailLoaded,
    aspect,
    loadThumbnail,
    handleThumbnailLoad,
    handleThumbnailError,
    handleVideoMetadata,
  }
}

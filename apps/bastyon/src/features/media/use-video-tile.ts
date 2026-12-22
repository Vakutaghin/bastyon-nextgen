import { formatCompact, formatStudioDate } from '@/features/media/studio-format'
import {
  formatDuration,
  mediaArtist,
  mediaCover,
  mediaTitle,
  postId,
} from '@/services/media/media-post'
import { useThumbnailFallback } from '@/composables/use-thumbnail-fallback'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MediaInfo } from '@/services/media/media-info'
import type { AdaptedPost } from '@/types/adapted-post'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
export function useVideoTile(props: { post: AdaptedPost; info?: MediaInfo | null }) {
  const { t } = useI18n()
  const { imageBlocked, mediaBlocked } = useTorMedia()
  const to = computed(() => `/post/${postId(props.post)}`)
  const title = computed(() => mediaTitle(props.post))
  const artist = computed(() => mediaArtist(props.post))
  const cover = computed(() => mediaCover(props.post, props.info))
  // Превью не загрузилось — ищем ролик, как плеер, потом заглушка.
  const { src: rawThumb, onError: onThumbError } = useThumbnailFallback(
    () => (imageBlocked.value ? null : safeHttpImageUrl(cover.value)),
    () => (mediaBlocked.value ? null : props.post.videoUrl)
  )
  /** Обложка вертикального ролика — целиком, с полосами, а не полоса из середины. */
  const portrait = ref(false)
  function onThumbLoad(e: Event): void {
    const img = e.target as HTMLImageElement
    portrait.value = img.naturalHeight > img.naturalWidth
  }
  const duration = computed(() => formatDuration(props.info?.duration))
  const avatar = computed(() =>
    imageBlocked.value ? undefined : safeHttpImageUrl(props.post.author?.avatar) || undefined
  )
  const authorPath = computed(
    () => `/${props.post.author?.name || props.post.author?.address || ''}`
  )

  const meta = computed(() => {
    const parts: string[] = []
    const live = props.info?.viewers !== undefined
    const views = live ? props.info?.viewers : props.info?.views
    if (typeof views === 'number' && Number.isSafeInteger(views) && views >= 0)
      parts.push(t(live ? 'media.watching' : 'media.views', { n: formatCompact(views) }, views))
    const ms = Date.parse(props.post.timestamp)
    if (Number.isFinite(ms)) parts.push(formatStudioDate(ms))
    return parts.join(' · ')
  })

  const thumbSrc = computed(() => (imageBlocked.value ? null : safeHttpImageUrl(rawThumb.value)))
  return {
    to,
    title,
    artist,
    thumbSrc,
    onThumbError,
    portrait,
    onThumbLoad,
    duration,
    avatar,
    authorPath,
    meta,
  }
}

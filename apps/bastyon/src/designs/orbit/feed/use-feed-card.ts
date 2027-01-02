import { usePostViewCounter } from '@/features/posts/card/use-post-views'
import { usePostMedia } from '@/features/posts/card/use-post-media'
import { postAudios } from '@/helpers/content/post-audios'
import { parsePeerTubeUrl } from '@/helpers/api/peertube-parser'
import { splitChapterText } from '@/helpers/content/timecode-parser'
import { computed, ref, watch } from 'vue'
import type { AdaptedPost } from '@/types/adapted-post'
import { DEFAULT_MAX_TEXT_LENGTH } from '@/features/posts/card/consts'
import { truncateTextKeepingLinks } from '@/helpers/common/truncate-text'
import { getPostShareId } from '@/features/posts/card/helpers'
import { useCardRestriction } from '@/features/posts/use-post-restriction'
import { usePostTopics } from '@/features/feed/use-post-topics'
import { useTorMedia } from '@/composables/use-tor-media'
import { postBodyText } from '@/helpers/content/post-body-text'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { safeDecode } from '@/helpers/content/safe-decode'
import { publicPostUrl } from '@/helpers/common/share-origin'

import { splitLinks, useCopyLink } from '../post/content-links'
export function useFeedCard(source: () => AdaptedPost, full: () => boolean) {
  const restriction = useCardRestriction(source)
  const hidden = computed(() => restriction.value || source().repostDeleted)
  const { imageBlocked, mediaBlocked } = useTorMedia()
  const avatar = computed(() =>
    imageBlocked.value ? null : safeHttpImageUrl(source().author.avatar)
  )
  const images = computed(() =>
    hidden.value || imageBlocked.value
      ? []
      : source()
          .images.map(safeHttpImageUrl)
          .filter((url): url is string => !!url)
  )
  const rich = computed(
    () =>
      !hidden.value &&
      (source().type === 'article' || /^\s*\{[\s\S]*"blocks"\s*:/.test(source().content))
  )
  const body = computed(() => {
    if (hidden.value) return ''
    const post = source()
    return !full() && post.type === 'article' && post.preview
      ? postBodyText({ content: post.preview })
      : postBodyText(post)
  })
  const link = computed(() => {
    if (hidden.value) return ''
    const raw = source().videoUrl ?? ''
    const url = /^https?:\/\//i.test(raw) ? raw : safeDecode(raw)
    return /^https?:\/\//i.test(url) && !body.value.includes(url) ? url : ''
  })
  const txid = computed(() => getPostShareId(source()))
  const href = computed(() => '/post/' + encodeURIComponent(txid.value))
  const { displayItems, handleTagClick } = usePostTopics(
    () => (hidden.value ? [] : source().tags),
    () => source().language
  )
  const expanded = ref(false)
  const preview = computed(() => truncateTextKeepingLinks(body.value, DEFAULT_MAX_TEXT_LENGTH))
  const canExpand = computed(() => !full() && preview.value !== body.value)
  const { videoPlayerRef, chapters, handleSeekTimecode } = usePostMedia(source)
  const playable = computed(() => {
    const post = source()
    if (
      hidden.value ||
      post.pending ||
      post.txFailed ||
      !post.videoUrl ||
      (post.type !== 'video' && post.type !== 'audio')
    )
      return
    if (!parsePeerTubeUrl(post.videoUrl)) return
    return post.videoUrl
  })
  const audios = computed(() => (playable.value ? postAudios(source()) : []))
  const video = computed(() => (audios.value.length ? undefined : playable.value))
  const { downloadQualities, viewsCount, viewsLabel, viewsLive } = usePostViewCounter(
    source,
    () => !!restriction.value || mediaBlocked.value,
    full
  )
  type Fragment = ReturnType<typeof splitLinks>[number] & { seconds?: number }
  const fragments = computed<Fragment[]>(() => {
    const parts = splitLinks(canExpand.value && !expanded.value ? preview.value : body.value)
    if (!video.value || !chapters.value.length) return parts
    const starts = new Set(chapters.value.map((c) => c.start))
    return parts.flatMap<Fragment>((part) => {
      if (part.href) return [part]
      return (
        splitChapterText(part.text, starts)?.map((piece) => ({
          text: piece.value,
          seconds: piece.type === 'tc' ? piece.seconds : undefined,
        })) ?? [part]
      )
    })
  })
  const { feedback, copy } = useCopyLink(() => publicPostUrl(txid.value))
  watch(txid, () => {
    expanded.value = false
  })
  return {
    rich,
    restriction,
    avatar,
    images,
    fragments,
    audios,
    video,
    downloadQualities,
    viewsCount,
    viewsLabel,
    viewsLive,
    videoPlayerRef,
    chapters,
    handleSeekTimecode,
    canExpand,
    link,
    href,
    displayItems,
    handleTagClick,
    expanded,
    feedback,
    copy,
  }
}

import { computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePlayback } from '@/composables/use-playback'
import { postAudios, totalDuration } from '@/helpers/content/post-audios'
import { audioState, toggle } from '@/services/media/audio-engine'
import { mediaCover, postId, toQueueItems } from '@/services/media/media-post'
import type { MediaInfo } from '@/services/media/media-info'
import { queuePostId, type QueueSource } from '@/stores/playback-queue-store'
import type { AdaptedPost } from '@/types/adapted-post'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
export interface MediaList {
  posts: AdaptedPost[]
  info: Map<string, MediaInfo>
  source?: QueueSource | null
}
export function useMediaList(props: MediaList) {
  const { imageBlocked } = useTorMedia()
  const { t } = useI18n()
  const { queue, playAll } = usePlayback()
  const failed = reactive(new Set<string>())

  /** txid поста, чья запись играет. */
  const currentId = computed(() => (queue.current ? queuePostId(queue.current) : null))
  const playing = computed(() => audioState.playing)

  /** Длительность; у поста с несколькими записями — всех вместе. */
  function durationOf(post: AdaptedPost): number | null {
    const audios = postAudios(post)
    if (audios.length) return totalDuration(audios)
    return props.info.get(post.videoUrl ?? '')?.duration ?? null
  }

  function coverOf(post: AdaptedPost): string | null {
    return imageBlocked.value
      ? null
      : safeHttpImageUrl(mediaCover(post, props.info.get(post.videoUrl ?? '')))
  }

  function playLabel(post: AdaptedPost): string {
    return postId(post) === currentId.value && playing.value ? t('media.pause') : t('media.play')
  }

  function play(index: number): void {
    const post = props.posts[index]
    if (!post) return
    // Уже играет — пауза или продолжение, без перезапуска очереди.
    if (post.type === 'audio' && postId(post) === currentId.value) {
      toggle()
      return
    }
    startList(post)
  }

  function startList(post?: AdaptedPost) {
    const list = props.posts.flatMap((p) => toQueueItems(p, props.info.get(p.videoUrl ?? '')))
    const start = post ? list.findIndex((x) => queuePostId(x) === postId(post)) : 0
    if (!list.length || start < 0) return
    playAll(list, start, props.source ?? null)
  }
  return { currentId, playing, failed, coverOf, playLabel, durationOf, play, startList }
}

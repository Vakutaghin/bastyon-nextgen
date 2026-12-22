import { computed, shallowRef, watch } from 'vue'
import { useRelatedVideos } from '@/composables/use-related-videos'
import { usePlayback } from '@/composables/use-playback'
import { useMediaList } from './use-media-list'
import { fetchMediaInfo, type MediaInfo } from '@/services/media/media-info'
import {
  mediaArtist,
  mediaTitle,
  mediaTypeOf,
  postId,
  toQueueItems,
} from '@/services/media/media-post'
import type { AdaptedPost } from '@/types/adapted-post'

export function useRelatedPlayback(props: { post: AdaptedPost }) {
  const { queue } = usePlayback()
  const { videos } = useRelatedVideos(
    () => props.post.author.address,
    () => postId(props.post)
  )
  const playable = computed(() => videos.value.filter(mediaTypeOf))
  const info = shallowRef(new Map<string, MediaInfo>())
  watch(
    playable,
    async (posts, _, onCleanup) => {
      let current = true
      onCleanup(() => {
        current = false
      })
      const fresh = await fetchMediaInfo(posts.map((post) => post.videoUrl!))
      if (current) info.value = fresh
    },
    { immediate: true }
  )

  const list = useMediaList({
    get posts() {
      return playable.value
    },
    get info() {
      return info.value
    },
    // Ссылка на исходный пост работает и после закрытия окна каталога.
    get source() {
      return {
        title: mediaTitle(props.post) || mediaArtist(props.post),
        path: '/post/' + postId(props.post),
      }
    },
  })
  function playNext(post: AdaptedPost) {
    if (queue.active && playable.value.includes(post))
      queue.enqueueAll(toQueueItems(post, info.value.get(post.videoUrl ?? '')), 'next')
  }
  return { ...list, videos, playable, playNext }
}

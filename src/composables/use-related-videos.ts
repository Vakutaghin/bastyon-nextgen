/**
 * Связанные видео для пост-страницы: другие видео/аудио того же автора
 * (`getprofilefeed` с фильтром по типу). Текущий пост исключается.
 *
 * «Same-author» — самый надёжный сигнал релевантности без рекомендательного
 * движка; reuse существующего профильного фид-RPC.
 */

import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { usePlayablePosts } from '@/features/media/use-playable-posts'
import { postId } from '@/services/media/media-post'
import { useBlockedAuthors } from '@/composables/use-blocked-authors'
import { useQuery } from '@tanstack/vue-query'
import { getByPRCWithAuth } from '@/helpers/api/request'
import { rpcEndpoints } from '@/helpers/api/rpc-endpoints'
import { extractPostsFromResponse, type AdaptedPost } from './use-feed'
import type { GetProfileFeedResponse } from '@/types/rpc-responses/get-profile-feed'

const VIDEO_TYPES = ['video', 'audio']

export function useRelatedVideos(
  authorAddress: MaybeRefOrGetter<string | null | undefined>,
  excludeTxid: MaybeRefOrGetter<string | null | undefined>,
  limit = 6
) {
  const address = computed(() => toValue(authorAddress) || '')
  const exclude = computed(() => toValue(excludeTxid) || '')

  const { data, isLoading, error } = useQuery<GetProfileFeedResponse>({
    queryKey: computed(() => ['related-videos', address.value, limit]),
    queryFn: ({ queryKey }) =>
      getByPRCWithAuth({
        method: rpcEndpoints.getProfileFeed,
        // Раскладка getprofilefeed — как в use-profile-feed (14 параметров):
        // адрес на индексе 10, перед ним зарезервированный ''. С 13 параметрами
        // (адрес на 9) нода отвечала «No profile address» и блок никогда не
        // показывался (K7, проверено живой пробой).
        parameters: [
          0, // height
          '', // txid
          limit + 6, // count — запас под исключение текущего поста
          '', // lang: все языки, как на странице автора
          [], // tagsfilter
          VIDEO_TYPES, // type
          [], // _param6
          [], // _param7
          [], // tagsexcluded
          '', // _param9 (reserved)
          queryKey[1], // address
          '', // keyword
          '', // orderby
          'desc', // ascdesc
        ],
        cachehash: Date.now().toString(36) + Math.random().toString(36).substring(2),
        options: { ex: true },
      }) as Promise<GetProfileFeedResponse>,
    enabled: computed(() => !!address.value),
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  })

  // Рекомендации тоже уважают блок-лист (решение Р3 по S21).
  const { filterBlocked } = useBlockedAuthors()

  const allowed = usePlayablePosts()
  const videos = computed<AdaptedPost[]>(() => {
    const seen = new Set([exclude.value])
    return allowed(filterBlocked(extractPostsFromResponse(data.value)))
      .filter((post) => {
        const id = postId(post)
        if (!id || seen.has(id) || post.author?.address !== address.value) return false
        if (post.type !== 'video' && post.type !== 'audio') return false
        seen.add(id)
        return true
      })
      .slice(0, limit)
  })

  return { videos, isLoading, error }
}

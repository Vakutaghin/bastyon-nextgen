import { computed, type Ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { getByPRCWithAuth } from '@/helpers/api/request'
import { rpcEndpoints } from '@/helpers/api/rpc-endpoints'
import { adaptPostData, mergeRepostContent, type RawFeedPost } from '@/helpers/common/post-mapper'
import { isTxid } from '@/helpers/content/txid'

async function fetchRawPost(txid: string): Promise<RawFeedPost | null> {
  const raw = await getByPRCWithAuth({
    method: rpcEndpoints.getRawTransactionWithMessageById,
    parameters: [[txid]],
  })
  if (!raw || typeof raw !== 'object') return null
  const wrapper = raw as { data?: unknown; contents?: unknown; result?: unknown }
  const data = wrapper.data as { contents?: unknown } | undefined
  const list = [raw, wrapper.data, wrapper.contents, data?.contents, wrapper.result].find(
    Array.isArray
  )
  const item: unknown = list?.[0]
  return item && typeof item === 'object' && !Array.isArray(item) ? (item as RawFeedPost) : null
}

function deleted(post: RawFeedPost) {
  return !!post.deleted || post.type === 'contentDelete'
}

/** Не публикуем промежуточную карточку репоста до проверки видимости оригинала. */
export async function fetchPostByTxid(txid: string) {
  if (!isTxid(txid)) return null
  const raw = await fetchRawPost(txid)
  if (!raw) return null
  if (deleted(raw)) return { deleted: true, post: null }
  const post = adaptPostData(raw, 0)
  if (raw.repost) {
    const original =
      isTxid(raw.repost) && raw.repost !== txid ? await fetchRawPost(raw.repost) : null
    if (!original) return null
    if (deleted(original)) return { deleted: true, post: null }
    mergeRepostContent(post, original)
  }
  return { deleted: false, post }
}

/** Одна запись Vue Query на пост для страниц, чата и поиска. */
export function usePostByTxid(txidRef: Ref<string | null | undefined>) {
  const txid = computed(() => txidRef.value ?? '')
  const enabled = computed(() => isTxid(txid.value))
  const query = useQuery({
    queryKey: ['posts', 'by-txid', txid] as const,
    queryFn: ({ queryKey }) => fetchPostByTxid(queryKey[2]),
    enabled,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    refetchOnWindowFocus: false,
  })
  return {
    post: computed(() => query.data.value?.post ?? null),
    isDeleted: computed(() => query.data.value?.deleted === true),
    isMissing: computed(() => !enabled.value || (query.isSuccess.value && !query.data.value)),
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    retry: () => query.refetch(),
  }
}

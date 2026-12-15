import { computed } from 'vue'
import { rpcEndpoints } from '@/helpers/api/rpc-endpoints'
import { useRpcQuery } from '@/composables/use-rpc-query'
import { useUIStore } from '@/stores/ui-store'
import type { GetTagsResponse } from '@/types/rpc-responses/get-tags'
export interface TagItem {
  id: number
  name: string
  count: number
}

// Возможные формы ответа API getTags — поэтому работаем через unknown + narrow.
interface RawTag {
  tag?: string
  name?: string
  count?: number
}

export function useTrendingTags() {
  const uiStore = useUIStore()
  const {
    data: tagsResponse,
    isLoading,
    error,
    refetch,
  } = useRpcQuery<GetTagsResponse>(
    // Ключ общий с подсказками редактора.
    () => ['tags', 'cloud', uiStore.contentLanguage, '100'],
    () => ({
      method: rpcEndpoints.getTags,
      parameters: ['', '100', '', uiStore.contentLanguage],
      options: { auth: false },
    }),
    {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    }
  )

  const tagsData = computed<TagItem[]>(() => {
    const response = tagsResponse.value as unknown
    let tags: RawTag[] = []

    if (Array.isArray(response)) {
      tags = response as RawTag[]
    } else if (response && typeof response === 'object') {
      const r = response as Record<string, unknown>
      if (Array.isArray(r.data)) tags = r.data as RawTag[]
      else if (Array.isArray(r.result)) tags = r.result as RawTag[]
      else if (Array.isArray(r.tags)) tags = r.tags as RawTag[]
    }

    if (tags.length === 0) return []

    return tags.map((tag, idx) => ({
      id: idx + 1,
      name: tag.tag || tag.name || String(tag),
      count: tag.count || 0,
    }))
  })

  return { tagsData, isLoading, error, refetch }
}

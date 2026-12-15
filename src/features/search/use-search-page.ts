import { computed, shallowRef, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useSearchStore } from '@/stores/search-store'
import {
  useSearchByType,
  useSearchPagination,
  useFeedByTags,
  parseTagOnlyQuery,
  type SearchTabType,
} from '@/composables/use-search-query'
import { sanitizeSearchQuery, type SearchPaging } from '@/services/search-service'
import { adaptPostData, type AdaptedPost } from '@/composables/use-feed'
import type { SearchUserResult } from '@/types/rpc-responses/search-users'
import type { SearchPost } from '@/types/rpc-responses/search-posts'
import type { SearchTag } from '@/types/rpc-responses/search-tags'
import { searchUserReputation } from './search-user-reputation'

const PAGE_SIZE = 20
export function useSearchPage() {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const searchStore = useSearchStore()

  const tabs: { key: SearchTabType; labelKey: string }[] = [
    { key: 'users', labelKey: 'search.tabUsers' },
    { key: 'posts', labelKey: 'search.tabPosts' },
    { key: 'tags', labelKey: 'search.tabTags' },
  ]

  const queryRaw = computed(() => {
    const q = route.query.q
    return typeof q === 'string' ? q : ''
  })

  const query = computed(() => sanitizeSearchQuery(queryRaw.value))

  // Tag-режим: запрос состоит только из #тегов — переключаем выдачу на
  // ленту с tagsfilter через `gethierarchicalstrip`. Это паритет с
  // оригинальным поведением `?sst=...` (main/index.js:1242,1287-1291).
  const tagList = computed<string[]>(() => parseTagOnlyQuery(queryRaw.value) ?? [])
  const isTagFilterMode = computed(() => tagList.value.length > 0)

  const activeType = computed<SearchTabType>(() => {
    if (isTagFilterMode.value) return 'posts'
    const t = route.query.type
    return t === 'posts' || t === 'tags' || t === 'users' ? t : 'users'
  })

  const visibleTabs = computed(() =>
    isTagFilterMode.value ? tabs.filter((t) => t.key === 'posts') : tabs
  )

  const pageCount = ref(1)

  const { fixedBlock, resolveBlock, isResolving } = useSearchPagination(query, activeType)

  // Высота блока и размер окна привязаны к одному запросу и вкладке.
  const previous = shallowRef<SearchUserResult[] | SearchPost[] | SearchTag[]>()
  let generation = 0
  watch([queryRaw, activeType], () => {
    generation++
    previous.value = undefined
    pageCount.value = 1
  })

  // При переходе назад поле повторяет запрос из адресной строки.
  watch(
    queryRaw,
    (q) => {
      searchStore.setQuery(q)
    },
    { immediate: true }
  )

  const paging = computed<SearchPaging>(() => ({
    start: 0,
    count: pageCount.value * PAGE_SIZE,
    fixedBlock: pageCount.value === 1 ? 0 : fixedBlock.value,
  }))

  const textQuery = computed(() => (isTagFilterMode.value ? '' : query.value))
  const searchQuery = useSearchByType(textQuery, activeType, paging)

  // Параллельная ветка для tag-режима. Запускается только когда
  // `isTagFilterMode === true` (enabled зависит от tags.length внутри
  // useFeedByTags), поэтому холостых RPC не делает.
  const feedCount = computed(() => pageCount.value * PAGE_SIZE)
  const feedLang = ref('') // '' = все языки (легаси-поведение для tag-фильтра)
  const tagFeedQuery = useFeedByTags(tagList, feedLang, feedCount)

  const source = computed(() => (isTagFilterMode.value ? tagFeedQuery : searchQuery))
  const isFetching = computed(() => isResolving.value || source.value.isFetching.value)
  const failed = computed(() => source.value.isError.value)
  function retry() {
    void source.value.refetch()
  }

  // При догрузке сохраняем уже видимые строки, в том числе после ошибки.
  // Только до смены запроса или типа выдачи.
  const rows = computed(() => {
    const data = isTagFilterMode.value ? tagFeedQuery.data.value?.contents : searchQuery.data.value
    return Array.isArray(data) ? data : (previous.value ?? [])
  })
  const usersResults = computed(() =>
    activeType.value === 'users' ? (rows.value as SearchUserResult[]) : []
  )
  const tagsResults = computed(() =>
    activeType.value === 'tags' ? (rows.value as SearchTag[]) : []
  )
  const adaptedPosts = computed<AdaptedPost[]>(() =>
    activeType.value === 'posts'
      ? (rows.value as SearchPost[])
          .filter((post) => post && post.deleted !== true && post.type !== 'contentDelete')
          .map((post, i) => adaptPostData(post, i, {}))
      : []
  )
  const hasResults = computed(
    () => usersResults.value.length + tagsResults.value.length + adaptedPosts.value.length > 0
  )
  const canLoadMore = computed(() => !failed.value && rows.value.length >= feedCount.value)
  function setType(t: SearchTabType): void {
    router.push({ path: '/search', query: { ...route.query, type: t, focus: undefined } })
  }

  async function loadMore() {
    if (!canLoadMore.value || isFetching.value) return
    const request = generation
    if (!isTagFilterMode.value && !fixedBlock.value) await resolveBlock()
    if (request !== generation) return
    previous.value = rows.value as SearchUserResult[] | SearchPost[] | SearchTag[]
    pageCount.value++
  }
  function openProfile(address: string): void {
    router.push({ name: 'profile', params: { userName: address } })
  }

  function goTagSearch(tag: string): void {
    router.push({ path: '/search', query: { q: `#${tag}`, type: 'posts' } })
  }

  function reputationOf(user: SearchUserResult): string {
    const value = searchUserReputation(user)
    return value === null ? '' : t('search.reputation', { n: value })
  }

  return {
    queryRaw,
    query,
    isTagFilterMode,
    tagList,
    visibleTabs,
    activeType,
    setType,
    usersResults,
    tagsResults,
    adaptedPosts,
    isFetching,
    failed,
    retry,
    hasResults,
    canLoadMore,
    loadMore,
    openProfile,
    goTagSearch,
    reputationOf,
  }
}

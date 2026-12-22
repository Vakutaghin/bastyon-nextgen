import { computed, nextTick } from 'vue'
import { useElementRef } from '@/services/layers/trigger'
import { useRoute, useRouter } from 'vue-router'
import { useSearchStore } from '@/stores/search-store'
import { MIN_QUERY_LENGTH } from '@/composables/use-search-query'
import { useSearchInput } from '@/features/search/use-search-input'
import { useSearchResults } from '@/features/search/use-search-results'
import { useSearchRecent } from '@/features/search/use-search-recent'
import { useSearchNavigation } from '@/features/search/use-search-navigation'
import {
  explorerRouteSuggestions,
  type ExplorerRouteSuggestion,
} from '@/features/explorer/use-explorer-search'
import { recordVisit } from '@/features/explorer/use-search-history'
import { useOpenIpfs } from '../media/use-open-ipfs'

export function useGlobalSearch(close: () => void) {
  const route = useRoute()
  const router = useRouter()
  const store = useSearchStore()
  store.setQuery(route.name === 'search' && typeof route.query.q === 'string' ? route.query.q : '')
  const input = useSearchInput(close, useOpenIpfs())
  const { searchQuery: query, debouncedQuery } = input
  const results = useSearchResults(debouncedQuery)
  const showResults = computed(() => debouncedQuery.value.length >= MIN_QUERY_LENGTH)
  const explorer = computed(() => explorerRouteSuggestions(query.value))
  function openExplorer(s: ExplorerRouteSuggestion) {
    recordVisit(s.value, s.kind)
    close()
    void router.push({ name: s.routeName, params: { [s.paramKey]: s.value } })
  }
  const recent = useSearchRecent(router, showResults, close)
  const navigation = useSearchNavigation(
    router,
    debouncedQuery,
    close,
    undefined,
    (id) => void router.push({ name: 'post', params: { txid: id } })
  )
  const { el: form, setRef: setForm } = useElementRef()
  function focus() {
    void nextTick(() => form.value?.querySelector('input')?.focus())
  }
  function move(event: KeyboardEvent) {
    if (event.isComposing) return
    const items = Array.from(
      form.value?.querySelectorAll<HTMLElement>('input, button[data-result]') ?? []
    )
    const i = items.indexOf(document.activeElement as HTMLElement)
    if (i < 0 || items.length < 2) return
    event.preventDefault()
    items[(i + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
  }
  return {
    ...input,
    ...results,
    ...navigation,
    ...recent,
    setForm,
    focus,
    move,
    showResults,
    explorer,
    openExplorer,
  }
}

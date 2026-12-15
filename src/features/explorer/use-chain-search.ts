import { useTemplateRef, computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { userErrorText } from '@/helpers/common/user-error'
import { getByPRC } from '@/helpers/api/request'
import { rpcEndpoints } from '@/helpers/api/rpc-endpoints'
import { getExplorerRpcConfig } from '@/composables/use-explorer-preferred-node'
import type { SearchByHashResponse } from '@/types/rpc-responses/search-by-hash'
import { classifyExplorerQuery } from '@/features/explorer/use-explorer-search'
import {
  useSearchHistory,
  recordVisit,
  removeEntry as removeEntryFn,
  clearHistory,
  type HistoryEntry,
  type HistoryKind,
} from '@/features/explorer/use-search-history'
import { shortenHash } from './format-explorer'
import { formatTimeAgo as formatRelativeTime } from '@/helpers/common/date-formatter'
export function useChainSearch(open: (kind: HistoryKind, value: string) => void) {
  const { t } = useI18n()

  const query = ref('')
  const resolving = ref(false)
  const errorMessage = ref('')
  const focused = ref(false)
  // ref на SC_SearchWrapper (styled-компонент): Vue кладёт сюда инстанс обёртки,
  // а не DOM-узел — сам элемент в `$el`.
  const wrapperRef = useTemplateRef<HTMLElement | { $el?: HTMLElement }>('wrapperRef')

  function wrapperEl(): HTMLElement | null {
    const r = wrapperRef.value
    if (!r) return null
    return r instanceof HTMLElement ? r : (r.$el ?? null)
  }

  const { filterByPrefix } = useSearchHistory()

  const classification = computed(() => classifyExplorerQuery(query.value))
  const canSubmit = computed(() => classification.value.value.length > 0)

  const hintLabel = computed(() => {
    switch (classification.value.kind) {
      case 'block-height':
        return t('explorerPage.searchHintBlock')
      case 'address':
        return t('explorerPage.searchHintAddress')
      case 'hash64':
        return t('explorerPage.searchHintHash')
      default:
        return ''
    }
  })

  const suggestions = computed(() => filterByPrefix(query.value).slice(0, 8))
  const dropdownVisible = computed(() => focused.value && suggestions.value.length > 0)

  function kindLabel(kind: HistoryKind): string {
    switch (kind) {
      case 'block':
        return t('explorerPage.searchSuggestionsKindBlock')
      case 'tx':
        return t('explorerPage.searchSuggestionsKindTx')
      case 'address':
        return t('explorerPage.searchSuggestionsKindAddress')
    }
  }

  function shortenValue(v: string): string {
    if (v.length > 24) return shortenHash(v, 10, 8)
    return v
  }

  function ageLabel(unixSeconds: number): string {
    return formatRelativeTime(unixSeconds)
  }

  let request = 0
  watch(
    query,
    () => {
      request++
      resolving.value = false
      errorMessage.value = ''
    },
    { flush: 'sync' }
  )
  function go(kind: HistoryKind, value: string) {
    focused.value = false
    query.value = ''
    recordVisit(value, kind)
    open(kind, value)
  }
  function pickSuggestion(entry: HistoryEntry) {
    go(entry.kind, entry.value)
  }
  function onRemoveEntry(entry: HistoryEntry) {
    removeEntryFn(entry.value, entry.kind)
  }

  function onClearAll() {
    clearHistory()
    focused.value = false
  }

  async function submit() {
    if (resolving.value) return
    const { kind, value } = classification.value
    if (!value) return
    focused.value = false
    errorMessage.value = ''
    if (kind === 'block-height') return go('block', value)
    if (kind === 'address') return go('address', value)
    const current = ++request
    resolving.value = true
    try {
      const resp = (await getByPRC(
        { method: rpcEndpoints.searchByHash, parameters: [value], options: { auth: false } },
        getExplorerRpcConfig()
      )) as SearchByHashResponse
      if (current !== request) return
      const type = resp?.data?.type
      if (type === 'transaction') return go('tx', value)
      if (type === 'address' || type === 'block') return go(type, value)
      if (kind === 'hash64') return go('block', value)
      errorMessage.value = t('explorerPage.searchErrorUnknown')
    } catch (e) {
      if (current !== request) return
      if (kind === 'hash64') return go('block', value)
      errorMessage.value = userErrorText(e, t('explorerPage.searchErrorNetwork'))
    } finally {
      if (current === request) resolving.value = false
    }
  }
  // Закрытие дропдауна по клику вне.
  function onDocumentClick(e: Event) {
    // Раньше здесь звался .contains у инстанса компонента: каждый клик на
    // странице эксплорера бросал TypeError, а дропдаун по клику вне не закрывался.
    const el = wrapperEl()
    if (!el) return
    if (!el.contains(e.target as Node)) {
      focused.value = false
    }
  }

  onMounted(() => {
    document.addEventListener('mousedown', onDocumentClick)
  })
  onBeforeUnmount(() => {
    request++
    document.removeEventListener('mousedown', onDocumentClick)
  })
  return {
    query,
    resolving,
    errorMessage,
    focused,
    canSubmit,
    hintLabel,
    suggestions,
    dropdownVisible,
    kindLabel,
    shortenValue,
    ageLabel,
    pickSuggestion,
    onRemoveEntry,
    onClearAll,
    submit,
  }
}

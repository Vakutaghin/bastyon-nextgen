import { useHelpPageContext } from './use-help-page'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { helpSearch } from '@/helpers/help/help-search'
const DEBOUNCE_MS = 150
export function useHelpSearch() {
  const page = useHelpPageContext()

  /** Запрос, по которому ищем: догоняет набранное с паузой. */
  const query = ref(page.searchQuery.value.trim())
  let timer: ReturnType<typeof setTimeout> | null = null
  watch(page.searchQuery, (value) => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => (query.value = value.trim()), DEBOUNCE_MS)
  })
  onBeforeUnmount(() => {
    if (timer) clearTimeout(timer)
  })

  const hits = computed(() => {
    const library = page.library.value
    return library && query.value ? helpSearch(library).search(query.value) : []
  })

  function open(event: MouseEvent, id: string): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return
    event.preventDefault()
    page.openTopic(id, query.value)
  }

  function openFirst(): void {
    query.value = page.searchQuery.value.trim()
    const first = hits.value[0]
    if (first) page.openTopic(first.id, query.value)
  }

  return { hits, query, open, openFirst }
}

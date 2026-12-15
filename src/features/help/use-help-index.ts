import { useHelpPageContext } from './use-help-page'
import { computed, ref } from 'vue'
import type { HelpIndexEntry } from '@/helpers/help/help-types'
export function useHelpIndex() {
  const page = useHelpPageContext()
  const expanded = ref<string | null>(null)

  const normalize = (s: string): string => s.trim().toLowerCase().replace(/ё/g, 'е')

  const entries = computed<HelpIndexEntry[]>(() => {
    const index = page.library.value?.index ?? []
    const q = normalize(page.indexFilter.value)
    if (!q) return index
    const starts: HelpIndexEntry[] = []
    const contains: HelpIndexEntry[] = []
    for (const entry of index) {
      const keyword = normalize(entry.keyword)
      if (keyword.startsWith(q)) starts.push(entry)
      else if (keyword.includes(q)) contains.push(entry)
    }
    return [...starts, ...contains]
  })

  const multi = (entry: HelpIndexEntry): boolean => entry.topics.length > 1

  function titleOf(id: string): string {
    return page.library.value?.topics.get(id)?.title ?? id
  }

  function choose(entry: HelpIndexEntry): void {
    const [only] = entry.topics
    if (!multi(entry) && only) page.openTopic(only)
    else expanded.value = expanded.value === entry.keyword ? null : entry.keyword
  }

  function open(event: MouseEvent, id: string): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return
    event.preventDefault()
    page.openTopic(id)
  }

  function openFirst(): void {
    const first = entries.value[0]
    if (first) choose(first)
  }

  return { entries, expanded, multi, titleOf, choose, open, openFirst }
}

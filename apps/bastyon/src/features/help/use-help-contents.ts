import { computed, provide, ref, watch } from 'vue'
import type { HelpTocNode as TocNode } from '@/helpers/help/help-types'
import { HELP_TREE } from './help-tree'
import { useHelpPageContext } from './use-help-page'

export function useHelpContents() {
  const page = useHelpPageContext()
  const toc = computed(() => page.library.value?.toc ?? [])
  const expanded = ref<ReadonlySet<string>>(new Set())

  function isBook(nodes: readonly TocNode[], id: string): boolean {
    return nodes.some((node) =>
      node.id === id ? node.children.length > 0 : isBook(node.children, id)
    )
  }

  function expand(id: string): void {
    if (!expanded.value.has(id)) expanded.value = new Set([...expanded.value, id])
  }

  function toggle(id: string): void {
    const next = new Set(expanded.value)
    if (!next.delete(id)) next.add(id)
    expanded.value = next
  }

  // Открытая статья раскрывает книги, в которых лежит.
  watch(
    () => [page.topicId.value, page.library.value] as const,
    ([id, library]) => {
      if (!id || !library) return
      const books = [...(library.trail.get(id) ?? [])]
      if (isBook(library.toc, id)) books.push(id)
      if (books.some((book) => !expanded.value.has(book))) {
        expanded.value = new Set([...expanded.value, ...books])
      }
    },
    { immediate: true }
  )

  provide(HELP_TREE, {
    expanded,
    current: computed(() => page.topicId.value),
    toggle,
    expand,
    open: (id: string) => page.openTopic(id),
  })

  return toc
}

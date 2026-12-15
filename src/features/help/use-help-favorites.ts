import { useHelpPageContext } from './use-help-page'
import { computed } from 'vue'
import { useHelpStore } from '@/stores/help-store'
export function useHelpFavorites() {
  const page = useHelpPageContext()
  const help = useHelpStore()

  const current = computed(() => page.topic.value?.id ?? null)
  const canAddCurrent = computed(() => !!current.value && !help.isFavorite(current.value))

  /** Статьи, которых в справке больше нет, не показываем. */
  const items = computed(() => help.favorites.filter((id) => page.library.value?.topics.has(id)))

  function titleOf(id: string): string {
    return page.library.value?.topics.get(id)?.title ?? id
  }

  function open(event: MouseEvent, id: string): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return
    event.preventDefault()
    page.openTopic(id)
  }

  return { current, canAddCurrent, items, titleOf, open, help }
}

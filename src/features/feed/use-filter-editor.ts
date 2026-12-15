import { useCategoryDraft } from '@/features/feed/use-category-draft'
import { useFiltersStore } from '@/stores/filters-store'
import type { Category } from '@/features/feed/categories-data'

export function useFilterEditor(
  { category, tagsOnly }: { category?: Category; tagsOnly?: boolean },
  close: () => void
) {
  const filters = useFiltersStore()
  const draft = useCategoryDraft(() => filters.customCategories, category, tagsOnly)
  const { name, tags, valid } = draft
  function submit() {
    if (!valid.value) return
    if (tagsOnly) filters.addTags(tags.value)
    else if (!filters.saveCustomCategory(name.value, tags.value, category?.id)) return
    close()
  }
  return { ...draft, submit }
}

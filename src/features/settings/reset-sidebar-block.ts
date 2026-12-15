import { useFiltersStore } from '@/stores/filters-store'
import type { SidebarBlockId } from '@/stores/header-layout'
import { useUIStore } from '@/stores/ui-store'
/**
 * Скрытый блок не действует: выбранное в нём сбрасывается. Иначе лента так и
 * осталась бы отобранной по категории, которой на экране больше нет, и
 * снять отбор было бы негде.
 */
export function resetSidebarBlock(id: SidebarBlockId): void {
  const filters = useFiltersStore()
  switch (id) {
    case 'feedSettings':
      if (filters.topFirst) filters.toggleTopFirst()
      filters.setMinReputation(null)
      useUIStore().setFeedLanguages([])
      break
    case 'categories':
      if (filters.selectedCategories.length || filters.excludedCategories.length)
        filters.clearCategorySelection()
      break
    case 'tags':
      if (filters.selectedTags.length > 0) filters.clearTagSelection()
      break
  }
}

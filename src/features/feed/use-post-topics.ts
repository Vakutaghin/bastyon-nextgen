import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFiltersStore } from '@/stores/filters-store'
import { safeDecode } from '@/helpers/content/safe-decode'
import { categoriesForLanguage } from './categories-data'

interface DisplayItem {
  type: 'category' | 'tag'
  id?: string
  name: string
  icon?: string
}

export function usePostTopics(
  source: () => string[] | undefined,
  language: () => string | undefined
) {
  const { t } = useI18n()
  const filtersStore = useFiltersStore()

  const decodedTags = computed<string[]>(() => {
    const tags = source()
    if (!tags || !Array.isArray(tags)) return []
    return tags.map(safeDecode)
  })

  const displayItems = computed<DisplayItem[]>(() => {
    const tags = decodedTags.value
    if (tags.length === 0) return []

    const uniqueTags = Array.from(new Set(tags))
    const categories: DisplayItem[] = []
    const remainingTags: DisplayItem[] = []
    const present = new Set(tags.map((tag) => tag.toLowerCase()))
    const grouped = new Set<string>()

    // В смешанной ленте сверяем полный набор на языке самого поста.
    // Названия остаются на языке интерфейса, свои группы не переводим.
    const lang = language()
    const localized = lang ? categoriesForLanguage(lang) : undefined
    for (const cat of filtersStore.allCategories) {
      const required =
        (cat.labelKey && localized?.find((item) => item.id === cat.id)?.tags) || cat.tags
      if (required.length && required.every((tag) => present.has(tag.toLowerCase()))) {
        required.forEach((tag) => grouped.add(tag.toLowerCase()))
        // Статические категории несут labelKey (i18n), кастомные/временные — сырое name.
        const displayName = cat.labelKey ? t(cat.labelKey) : (cat.name ?? '')
        categories.push({ type: 'category', id: cat.id, name: displayName, icon: cat.icon })
      }
    }

    for (const tag of uniqueTags) {
      if (!grouped.has(tag.toLowerCase())) remainingTags.push({ type: 'tag', name: tag })
    }

    return [...categories, ...remainingTags]
  })

  function handleTagClick(item: DisplayItem): void {
    if (item.type === 'category') {
      filtersStore.toggleCategorySelection(item.id ?? '')
    } else {
      filtersStore.addTemporaryCategory(item.name)
    }
  }
  return { displayItems, handleTagClick }
}

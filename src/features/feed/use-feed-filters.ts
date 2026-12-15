import { computed, type ComputedRef } from 'vue'
import type { useFiltersStore } from '@/stores/filters-store'
import type { useUIStore } from '@/stores/ui-store'
import type { FeedQueryContext } from '@/composables/helpers/feed-queries'
import { categoriesForLanguage } from './categories-data'

// pocketnet.core, WebRpcUtils.cpp, ParseRequestTags: по 10 на каждый список.
const RPC_TAG_LIMIT = 10

/** Язык не отбирают: «Подписки» — на всех языках, «Избранное» — свой список. */
const ANY_LANGUAGE_TABS = new Set([2, 6])

export type Scope = Pick<FeedQueryContext, 'lang' | 'allTags' | 'excludedTags'>

export function useFeedFilters(
  filtersStore: ReturnType<typeof useFiltersStore>,
  uiStore: ReturnType<typeof useUIStore>,
  languages: ComputedRef<string[]>
) {
  // Запросы и сброс страниц зависят от значений фильтров. Ссылки на массивы
  // меняются и при чтении сохраненных настроек без изменения самих значений.
  const filterKey = computed(() =>
    JSON.stringify([
      filtersStore.activeTab,
      filtersStore.topFirst,
      filtersStore.topFeedDepth,
      filtersStore.activeSortFilter,
      languages.value,
      filtersStore.minReputation,
      filtersStore.selectedCategories,
      filtersStore.excludedCategories,
      filtersStore.selectedTags,
      filtersStore.customCategories,
    ])
  )

  // Маппинг activeTab → contentTypes (фильтр по типу контента в RPC).
  const buildContentTypes = (): string[] => {
    if (filtersStore.activeTab === 3) return ['video']
    if (filtersStore.activeTab === 4) return ['audio']
    if (filtersStore.activeTab === 5) return ['article']
    return []
  }

  /**
   * Теги выбранной категории на языке `language`. Готовые категории у каждого
   * языка свои (categories-data), в сторе — на главном языке ленты; свои и
   * временные категории — одни на все языки.
   */
  const categoryTags = (id: string, language: string): string[] => {
    const category = filtersStore.allCategories.find((c) => c.id === id)
    if (!category) return []
    const own =
      filtersStore.customCategories.some((c) => c.id === id) ||
      (filtersStore.temporaryCategories ?? []).some((c) => c.id === id)
    if (own || !language || language === uiStore.contentLanguage) return category.tags
    return categoriesForLanguage(language).find((c) => c.id === id)?.tags ?? category.tags
  }

  const buildAllTags = (language: string, exclude = false): string[] => {
    const ids = exclude ? filtersStore.excludedCategories : filtersStore.selectedCategories
    const tags = ids.flatMap((id) => categoryTags(id, language))
    if (!exclude) tags.push(...filtersStore.selectedTags)
    return [...new Set(tags.map((tag) => encodeURIComponent(tag.toLowerCase())))]
  }

  // Длинные списки включения объединяем как разные языки, со своим курсором
  // и удалением повторных txid. Исключения сверх лимита проверяем в visibleFilter.
  function feedScopes(): Scope[] {
    if (Number(filtersStore.activeTab) === 6) return [{ lang: '', allTags: [] }]
    return tabLanguages().flatMap((lang) => {
      const tags = buildAllTags(lang)
      const excludedTags = buildAllTags(lang, true).slice(0, RPC_TAG_LIMIT)
      const scopes: Scope[] = []
      for (let i = 0; i < Math.max(1, tags.length); i += RPC_TAG_LIMIT) {
        scopes.push({ lang, allTags: tags.slice(i, i + RPC_TAG_LIMIT), excludedTags })
      }
      return scopes
    })
  }

  /** Языки, на которых идут запросы этой вкладки; '' — язык не отбирается. */
  const tabLanguages = (): string[] =>
    ANY_LANGUAGE_TABS.has(Number(filtersStore.activeTab)) ? [''] : languages.value

  return { filterKey, buildContentTypes, buildAllTags, tabLanguages, feedScopes }
}

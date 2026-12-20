import { defineStore } from 'pinia'
import { filtersData } from '@/features/feed/filters-data'
import { tabsData } from '@/features/feed/tabs-data'
import { categoriesForLanguage, type Category } from '@/features/feed/categories-data'
import { normalizeTag } from '@/features/posts/post-tags'
import { useUIStore } from './ui-store'

type FeedTab = (typeof tabsData)[number]

// Локальный тип, синхронизированный с формой filtersData.
// Когда filters-data.ts получит свой интерфейс — удалить отсюда.
interface FeedFilter {
  id: number
  labelKey: string
  active: boolean
}
import {
  FEED_MODE_TO_TAB_ID,
  SORT_FILTER_MAP,
  TIME_FILTER_DEPTH_MAP,
  DEFAULT_TOP_FEED_DEPTH,
  CUSTOM_CATEGORY_ICON,
  TEMP_CATEGORY_ICON,
  REMOVED_SPACE_CATEGORY_ID,
  MIN_REPUTATION_RANGE,
} from './filters-store-consts'
import { loadFiltersFromSettings, saveFiltersToSettings } from './filters-persistence'

export const useFiltersStore = defineStore('filters', {
  state: () => {
    // Определяем начальный таб из URL ?feedMode=…
    const urlParams = new URLSearchParams(window.location.search)
    const feedMode = urlParams.get('feedMode')

    // Дефолтный таб — либо помеченный active в tabsData, либо первый, либо id=1.
    const fromUrl = feedMode ? FEED_MODE_TO_TAB_ID[feedMode] : undefined
    const initialTabId =
      fromUrl ?? (tabsData.find((tab: FeedTab) => tab.active)?.id || tabsData[0]?.id || 1)

    // Подготавливаем табы с правильным активным состоянием
    const initialTabs: FeedTab[] = JSON.parse(JSON.stringify(tabsData))
    initialTabs.forEach((tab: FeedTab) => {
      tab.active = tab.id === initialTabId
    })

    return {
      timeFilters: JSON.parse(JSON.stringify(filtersData.timeFilters)),
      sortFilters: JSON.parse(JSON.stringify(filtersData.sortFilters)),
      activeTab: initialTabId as number | string,
      tabs: initialTabs,
      selectedCategories: [] as string[],
      excludedCategories: [] as string[],
      customCategories: [] as Category[], // Кастомные категории (сохраняются в IDB, создаются пользователем вручную)
      temporaryCategories: [] as Category[], // Временные категории (не сохраняются в IDB, создаются при клике на тег в посте, живут до перезагрузки)
      selectedTags: [] as string[],
      matchAllTags: false,
      // Дефолт OFF: главная лента идёт по дате (gethistoricalstrip). Тоггл
      // «Сначала лучшее» переводит её на gettopfeed (лента «Лучшее»).
      topFirst: false,
      // «Новые посты сразу»: новые посты встают наверх ленты по дате сами,
      // без пилюли «N новых постов» (use-infinite-feed, checkLive).
      liveFeed: false,
      // «Репутация авторов»: посты авторов с репутацией ниже в ленте не
      // показываются (use-infinite-feed, feed-pager); null — любая.
      minReputation: null as number | null,
      isInitialized: false,
      isInitializing: false,
    }
  },

  getters: {
    /**
     * Получает полный список категорий (статические + кастомные + временные)
     * Кастомные и временные выводятся сверху. Теги готовых категорий — на языке
     * ленты (как в legacy, где он совпадал с языком интерфейса), названия — на
     * языке интерфейса.
     */
    allCategories(): Category[] {
      const builtIn = categoriesForLanguage(useUIStore().contentLanguage)
      // Объединяем списки, исключая дубликаты по ID
      const all = [...this.temporaryCategories, ...this.customCategories, ...builtIn]

      // Убираем дубликаты (если вдруг временная категория совпадает с кастомной или статической)
      const unique = new Map()
      all.forEach((cat) => {
        if (!unique.has(cat.id)) {
          unique.set(cat.id, cat)
        }
      })

      return Array.from(unique.values())
    },

    /**
     * Получает активный фильтр времени
     */
    activeTimeFilter(): string | number | null {
      const active = this.timeFilters.find((filter: FeedFilter) => filter.active)
      return active?.id || null
    },

    /**
     * Получает активный фильтр сортировки
     */
    activeSortFilter(): string | number | null {
      const active = this.sortFilters.find((filter: FeedFilter) => filter.active)
      return active?.id || null
    },

    /** Значение orderby для активного фильтра сортировки (см. SORT_FILTER_MAP). */
    orderby(): string {
      return SORT_FILTER_MAP[this.activeSortFilter as number] || 'score'
    },

    /**
     * Окно `depth` (в БЛОКАХ) для ленты «Лучшее» (`gettopfeed`), выведенное из
     * активного фильтра времени. Используется только когда включён `topFirst`.
     */
    topFeedDepth(): number {
      return TIME_FILTER_DEPTH_MAP[this.activeTimeFilter as number] ?? DEFAULT_TOP_FEED_DEPTH
    },

    /**
     * Получает направление сортировки (ascdesc)
     * По умолчанию 'desc' для всех фильтров
     */
    ascdesc(): 'asc' | 'desc' {
      return 'desc'
    },
  },

  actions: {
    /**
     * Инициализация настроек из IndexedDB
     */
    async init() {
      if (this.isInitialized || this.isInitializing) return
      this.isInitializing = true

      const snapshot = await loadFiltersFromSettings()
      if (snapshot.customCategories) this.customCategories = snapshot.customCategories
      this.excludedCategories = snapshot.mutedCategoryIds ?? []
      // Временные категории из постов живут только до перезапуска.
      this.selectedCategories = (snapshot.selectedCategories ?? []).filter(
        (id) => !id.startsWith('temp_') && !this.excludedCategories.includes(id)
      )
      this.matchAllTags = snapshot.matchAllTags ?? false
      if (snapshot.selectedTags) this.selectedTags = snapshot.selectedTags
      if (snapshot.topFirst !== undefined) this.topFirst = snapshot.topFirst
      if (snapshot.liveFeed !== undefined) this.liveFeed = snapshot.liveFeed
      if (snapshot.minReputation !== undefined) this.minReputation = snapshot.minReputation

      // «Космос» был только в NextGen, в legacy такой категории нет. Кто её
      // выбрал, получает ту же выборку своей категорией с тегом «космос».
      if (this.selectedCategories.includes(REMOVED_SPACE_CATEGORY_ID)) {
        this.selectedCategories = this.selectedCategories.filter(
          (id) => id !== REMOVED_SPACE_CATEGORY_ID
        )
        this.addCustomCategory('Космос')
      }

      this.isInitialized = true
      this.isInitializing = false
    },

    /** Сохранение настроек в IndexedDB. */
    async saveSettings() {
      await saveFiltersToSettings({
        selectedCategories: this.selectedCategories.filter((id) => !id.startsWith('temp_')),
        mutedCategoryIds: this.excludedCategories.filter((id) => !id.startsWith('temp_')),
        customCategories: this.customCategories,
        selectedTags: this.selectedTags,
        matchAllTags: this.matchAllTags,
        topFirst: this.topFirst,
        liveFeed: this.liveFeed,
        minReputation: this.minReputation,
      })
    },

    /**
     * Переключает режим "Сначала лучшее"
     */
    toggleTopFirst() {
      this.topFirst = !this.topFirst
      this.saveSettings()
    },

    /** Переключает «Новые посты сразу». */
    toggleLiveFeed() {
      this.liveFeed = !this.liveFeed
      void this.saveSettings()
    },

    /** «Репутация авторов»: целое в пределах MIN_REPUTATION_RANGE; null — любая. */
    setMinReputation(value: number | null) {
      const next =
        value === null || !Number.isFinite(value)
          ? null
          : Math.min(
              MIN_REPUTATION_RANGE.max,
              Math.max(MIN_REPUTATION_RANGE.min, Math.round(value))
            )
      if (next === this.minReputation) return
      this.minReputation = next
      void this.saveSettings()
    },

    /**
     * Выбирает фильтр времени
     */
    selectTimeFilter(filterId: string | number): void {
      this.timeFilters.forEach((filter: FeedFilter) => {
        filter.active = filter.id === filterId
      })
    },

    /**
     * Выбирает фильтр сортировки
     */
    selectSortFilter(filterId: string | number): void {
      this.sortFilters.forEach((filter: FeedFilter) => {
        filter.active = filter.id === filterId
      })
    },

    /**
     * Переключает выбор категории
     */
    toggleCategorySelection(categoryId: string): void {
      const index = this.selectedCategories.indexOf(categoryId)
      if (index === -1) {
        this.excludedCategories = this.excludedCategories.filter((id) => id !== categoryId)
        this.selectedCategories.push(categoryId)
      } else {
        this.selectedCategories.splice(index, 1)
      }
      this.saveSettings()
    },

    toggleCategoryExclusion(categoryId: string) {
      if (this.excludedCategories.includes(categoryId)) {
        this.excludedCategories = this.excludedCategories.filter((id) => id !== categoryId)
      } else {
        this.selectedCategories = this.selectedCategories.filter((id) => id !== categoryId)
        this.excludedCategories.push(categoryId)
      }
      void this.saveSettings()
    },

    /**
     * Очищает выбор категорий (все выключены)
     */
    clearCategorySelection(): void {
      this.selectedCategories = []
      this.excludedCategories = []
      this.saveSettings()
    },

    /**
     * Переключает выбор тега
     */
    addTags(tags: string[]) {
      this.selectedTags = [
        ...new Set([...this.selectedTags, ...tags].map((tag) => tag.toLowerCase())),
      ]
      void this.saveSettings()
    },

    setMatchAllTags(value: boolean): void {
      this.matchAllTags = value
      void this.saveSettings()
    },

    toggleTag(raw: string): void {
      const tagName = raw.toLowerCase()
      const index = this.selectedTags.findIndex((t) => t.toLowerCase() === tagName)
      if (index === -1) {
        this.selectedTags.push(tagName)
      } else {
        this.selectedTags.splice(index, 1)
      }
      this.saveSettings()
    },

    /**
     * Очищает выбор тегов
     */
    clearTagSelection(): void {
      this.selectedTags = []
      this.matchAllTags = false
      this.saveSettings()
    },

    /**
     * Выбирает таб
     */
    selectTab(tabId: string | number): void {
      this.tabs.forEach((tab: FeedTab) => {
        tab.active = tab.id === tabId
      })
      this.activeTab = tabId
    },

    /**
     * Обновляет доступность табов в зависимости от авторизации
     */
    updateTabsAvailability(isAuthorized: boolean): void {
      const subsTab = this.tabs.find((tab: FeedTab) => tab.id === 2)
      if (subsTab) {
        subsTab.disabled = !isAuthorized

        // Если мы были на вкладке подписок и разлогинились - переходим на ленту
        if (subsTab.disabled && this.activeTab === 2) {
          this.selectTab(1)
        }
      }
    },

    // Имя можно менять, поэтому id остаётся прежним. После переименования
    // старое имя свободно, но соответствующий ему id может быть ещё занят.
    saveCustomCategory(rawName: string, rawTags: string[], editId?: string): boolean {
      const name = rawName.trim()
      const tags = [...new Set(rawTags.map(normalizeTag).filter(Boolean))]
      if (!name || !tags.length) return false
      const key = name.toLowerCase()
      if (this.customCategories.some((c) => c.id !== editId && c.name?.toLowerCase() === key))
        return false
      if (editId) {
        const current = this.customCategories.find((c) => c.id === editId)
        if (!current) return false
        Object.assign(current, { name, tags })
      } else {
        const base = 'custom_' + key
        let id = base
        let suffix = 1
        while (this.customCategories.some((c) => c.id === id)) id = base + '_' + suffix++
        this.customCategories.unshift({ id, name, icon: CUSTOM_CATEGORY_ICON, tags })
        this.selectedCategories.push(id)
      }
      void this.saveSettings()
      return true
    },

    addCustomCategory(name: string, tags: string[] = [name]) {
      const existing = this.customCategories.find(
        (c) => c.name?.toLowerCase() === name.trim().toLowerCase()
      )
      if (!existing) return this.saveCustomCategory(name, tags)
      if (!this.selectedCategories.includes(existing.id)) this.toggleCategorySelection(existing.id)
      return false
    },

    /**
     * Удаляет кастомную или временную категорию
     */
    removeCustomCategory(categoryId: string) {
      this.customCategories = this.customCategories.filter((c) => c.id !== categoryId)
      this.temporaryCategories = this.temporaryCategories.filter((c) => c.id !== categoryId)
      this.excludedCategories = this.excludedCategories.filter((id) => id !== categoryId)
      this.selectedCategories = this.selectedCategories.filter((id) => id !== categoryId)
      this.saveSettings()
    },

    /**
     * Добавляет временную категорию (при клике из поста)
     * Она стирается при перезагрузке страницы (не сохраняется в IDB)
     */
    addTemporaryCategory(tag: string) {
      const id = `temp_${tag.toLowerCase()}`

      // Один тег не должен расширять фильтр до всех тегов группы.
      const existing = this.allCategories.find(
        (c) => c.tags.length === 1 && c.tags[0] === tag.toLowerCase()
      )
      if (existing) {
        if (!this.selectedCategories.includes(existing.id))
          this.toggleCategorySelection(existing.id)
        return
      }

      // Если нет, создаём временную
      const newCategory: Category = {
        id,
        name: tag,
        icon: TEMP_CATEGORY_ICON,
        tags: [tag.toLowerCase()],
      }

      this.temporaryCategories.unshift(newCategory)

      // И сразу выбираем её
      if (!this.selectedCategories.includes(id)) {
        this.selectedCategories.push(id)
        this.saveSettings()
      }
    },

    /**
     * Сбрасывает все фильтры
     */
    resetFilters(): void {
      this.timeFilters.forEach((filter: FeedFilter, index: number) => {
        filter.active = index === 0
      })
      this.sortFilters.forEach((filter: FeedFilter, index: number) => {
        filter.active = index === 0
      })
    },
  },
})

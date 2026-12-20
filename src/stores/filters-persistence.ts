// Load/save сохраняемой части состояния стора фильтров в IDB settings.

import { settingsAPI } from '@/db/apis/settings-api'
import type { Category } from '@/features/feed/categories-data'
import { FILTERS_SETTINGS_KEY } from './filters-store-consts'

/** Снимок состояния, который персистится. customCategories и selectedTags — массивы. */
export interface FiltersSnapshot {
  selectedCategories: string[]
  mutedCategoryIds: string[]
  customCategories: Category[]
  selectedTags: string[]
  matchAllTags?: boolean
  topFirst: boolean
  /** «Новые посты сразу»: новые встают наверх ленты сами. */
  liveFeed: boolean
  /** «Репутация авторов»: посты авторов с репутацией ниже в ленте не показываются; null — любая. */
  minReputation: number | null
}

/**
 * Загружает сохранённый снимок фильтров из IDB. Обрабатывает legacy `excludedCategories`
 * (после флипа логики просто игнорируется — стартуем с пустыми selectedCategories).
 * Возвращает Partial — поля, которые удалось распарсить.
 */
/** Сырой персистнутый блоб (включая legacy-поля), читаем защитно. */
interface PersistedFilters {
  customCategories?: Category[]
  selectedCategories?: string[]
  excludedCategories?: string[]
  mutedCategoryIds?: string[]
  selectedTags?: string[]
  matchAllTags?: boolean
  topFirst?: boolean
  liveFeed?: boolean
  minReputation?: number | null
}

export async function loadFiltersFromSettings(): Promise<Partial<FiltersSnapshot>> {
  try {
    const settings = (await settingsAPI.get(FILTERS_SETTINGS_KEY)) as
      | PersistedFilters
      | null
      | undefined
    if (!settings) return {}

    const snapshot: Partial<FiltersSnapshot> = {}

    if (Array.isArray(settings.customCategories)) {
      snapshot.customCategories = settings.customCategories
    }
    if (Array.isArray(settings.selectedCategories)) {
      snapshot.selectedCategories = settings.selectedCategories
    } else if (
      Array.isArray(settings.excludedCategories) &&
      settings.excludedCategories.length > 0
    ) {
      // Legacy "excludedCategories": после флипа логики не мигрируем — стартуем пусто.
      snapshot.selectedCategories = []
    }
    // Отдельное поле, чтобы не активировать прежний инвертированный фильтр.
    if (Array.isArray(settings.mutedCategoryIds)) {
      snapshot.mutedCategoryIds = settings.mutedCategoryIds.filter((id) => typeof id === 'string')
    }
    if (Array.isArray(settings.selectedTags)) {
      snapshot.selectedTags = settings.selectedTags
    }
    // Как и liveFeed: строка "false" из битой записи иначе читалась бы как «да».
    if (typeof settings.matchAllTags === 'boolean') snapshot.matchAllTags = settings.matchAllTags
    if (typeof settings.topFirst === 'boolean') {
      snapshot.topFirst = settings.topFirst
    }
    if (typeof settings.liveFeed === 'boolean') {
      snapshot.liveFeed = settings.liveFeed
    }
    if (settings.minReputation === null || Number.isFinite(settings.minReputation)) {
      snapshot.minReputation = settings.minReputation ?? null
    }
    return snapshot
  } catch (e) {
    console.error('Failed to load filters settings:', e)
    return {}
  }
}

/** Сохраняет снимок в IDB. Глубокое копирование через JSON, чтобы оторваться от реактивности. */
export async function saveFiltersToSettings(snapshot: FiltersSnapshot): Promise<void> {
  try {
    await settingsAPI.set(FILTERS_SETTINGS_KEY, {
      mutedCategoryIds: [...snapshot.mutedCategoryIds],
      selectedCategories: JSON.parse(JSON.stringify(snapshot.selectedCategories)),
      customCategories: JSON.parse(JSON.stringify(snapshot.customCategories)),
      selectedTags: JSON.parse(JSON.stringify(snapshot.selectedTags)),
      matchAllTags: snapshot.matchAllTags,
      topFirst: snapshot.topFirst,
      liveFeed: snapshot.liveFeed,
      minReputation: snapshot.minReputation,
    })
  } catch (e) {
    console.error('Failed to save filters settings:', e)
  }
}

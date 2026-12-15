/**
 * Composable для infinite scroll (ленивой загрузки) ленты постов
 *
 * Использует Intersection Observer для определения, когда пользователь
 * приближается к концу ленты, и автоматически загружает следующую порцию постов.
 */

import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { extractPostsFromResponse, type AdaptedPost } from './use-feed'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { useFiltersStore } from '@/stores/filters-store'
import { useUIStore } from '@/stores/ui-store'
import { SparseLanguageTimeout } from './helpers/date-feed'
import {
  collectVisible,
  toFeedResponse,
  type FeedPageResponse,
  type PageSource,
} from './helpers/feed-pager'
import { useFeedFilters } from '@/features/feed/use-feed-filters'
import { createFeedPages } from '@/features/feed/feed-pages'
import { useFeedUpdates } from '@/features/feed/use-feed-updates'
import { useFeedSnapshot } from '@/features/feed/use-feed-snapshot'
import { useLoadMoreSentinel } from './use-load-more-sentinel'
import {
  fetchAndMergeRepostOriginals,
  enrichWithUserScores,
  preloadLastCommentAuthors,
} from './helpers/feed-enrichment'
import { extractErrorMessage } from '@/helpers/common/extract-error-message'
import { NoDirectNodesError } from '@/helpers/api/direct-nodes/node-pool'
import { t } from '@/i18n'

export { isConnectionFailure } from '@/features/feed/use-feed-snapshot'

/**
 * Текст ошибки ленты. Не ответила ни одна нода — словами настроек
 * подключения, а не технической строкой «No Pocketnet nodes answered directly».
 */
export function feedErrorText(err: unknown): string {
  if (err instanceof NoDirectNodesError) return t('settings.network.statusNoNodes')
  if (err instanceof SparseLanguageTimeout) {
    return t(err.first ? 'postCard.sparseLanguageNone' : 'postCard.sparseLanguageGap')
  }
  return extractErrorMessage(err)
}

/**
 * Страниц подряд, где порог репутации скрыл всё, — после стольких лента
 * перестаёт искать сама и ждёт «Искать дальше» (за раз — до пяти страниц
 * ноды, collectVisible).
 */
const MAX_HIDDEN_PAGES = 3
/**
 * Сколько страниц подряд из одних уже показанных постов терпеть, прежде чем
 * считать ленту законченной. Такая страница — не конец: идём дальше сами.
 */
const MAX_REPEATED_PAGES = 3

/**
 * Параметры для useInfiniteFeed
 */
export interface UseInfiniteFeedOptions {
  /** Начальное количество постов для первой загрузки */
  initialLimit?: number
  /** Количество постов для каждой последующей загрузки */
  pageSize?: number
  /** За сколько пикселей до конца просить страницу (по умолчанию PREFETCH_SCREENS экранов) */
  threshold?: number
  /** Язык контента. Если не задан — берётся реактивно из ui-store (фильтр языка ленты). */
  lang?: string
  /** Включен ли запрос */
  enabled?: boolean
}

/**
 * Infinite scroll для hierarchical strip
 */
export function useInfiniteFeed(options: UseInfiniteFeedOptions = {}) {
  const { initialLimit = 20, pageSize = 20, threshold, enabled = true } = options

  const authStore = useAuthStore()
  const filtersStore = useFiltersStore()
  const uiStore = useUIStore()

  // Языки контента: явно переданный (options.lang) приоритетнее, иначе — языки
  // ленты из ui-store, а без них — язык интерфейса (legacy брал
  // `app.localization.key`). Реактивны: смена языков перезагружает ленту.
  const languages = computed<string[]>(() =>
    options.lang ? [options.lang] : [...uiStore.contentLanguages]
  )

  onMounted(() => {
    if (!filtersStore.isInitialized) {
      filtersStore.init()
    }
  })

  // Состояние пагинации
  const allPosts = ref<ReturnType<typeof extractPostsFromResponse>>([])
  const lastTxid = ref<string>('')
  const hasMore = ref(true)
  const isLoadingMore = ref(false)
  const loadMoreTrigger = ref<HTMLElement | null>(null)
  // Отслеживаем текущий txid для запроса
  const currentTxidForQuery = ref<string>('')
  /** Ленту на этом языке нода целыми страницами не собирает — посты приходят по одному (date-feed.ts). */
  const sparse = ref(false)
  /** Страниц подряд, в которых не нашлось ничего нового. */
  let repeatedPages = 0
  /** Страниц подряд, где порог репутации скрыл всё. */
  let hiddenPages = 0
  /** Порог скрыл всё на MAX_HIDDEN_PAGES страницах подряд: сама лента дальше не ищет. */
  const hiddenPaused = ref(false)
  /** Сколько постов скрыл порог репутации в этой ленте. */
  const hiddenTotal = ref(0)
  /**
   * Источник страниц текущей ленты. Лента из нескольких языков помнит очереди
   * постов каждого языка (feed-pager), поэтому новый — только с головы ленты.
   */
  let pageSource: PageSource | null = null

  // Поколение ленты. Растёт при любом сбросе (смена фильтров/вкладки/языка).
  // Обработчик ответа держит паузу на `await` внутри — за это время фильтр мог
  // смениться, и раньше страница старого таба доклеивалась в новую ленту (S16).
  const feedGeneration = ref(0)

  // Ошибка догрузки СТРАНИЦЫ (не первой загрузки): показывается под лентой,
  // уже загруженные посты остаются на экране (V35).
  const loadMoreError = ref<string | null>(null)

  // Ответ по текущему фильтру уже разобран и разложен в allPosts. Без этого
  // признака «Лента пуста» мигала: между «isLoading стал false» и «посты
  // разложены» проходит асинхронная догрузка оригиналов репостов, и в это
  // окно лента выглядела пустой и загруженной одновременно.
  const hasSettled = ref(false)

  const address = () => authStore.address || ''
  const filters = useFeedFilters(filtersStore, uiStore, languages)
  const { filterKey } = filters
  const pages = createFeedPages(filtersStore, filters, address, initialLimit, pageSize)
  const { openPageSource, visibleFilter, anySparse } = pages

  // Сбрасываем ленту и меняем ключ запроса по одному и тому же признаку.
  // Позднее чтение тех же массивов из IndexedDB не должно стирать пришедшие посты.
  watch(filterKey, () => {
    feedGeneration.value += 1
    lastTxid.value = ''
    currentTxidForQuery.value = ''
    hasSettled.value = false
    hasMore.value = true
    allPosts.value = []
    savedAt.value = null
    isLoadingMore.value = false
    loadMoreError.value = null
    resetCount()
    resetHidden()
  })

  const queryKey = computed(() => [
    'feed',
    'hierarchical-strip-infinite',
    filterKey.value,
    currentTxidForQuery.value || 'initial',
  ])

  function resetHidden(): void {
    hiddenPages = 0
    hiddenPaused.value = false
    hiddenTotal.value = 0
  }

  // Запрос данных — все варианты вкладок диспатчатся в buildFeedQueryByTab.
  const { data, isLoading, error, refetch } = useQuery<FeedPageResponse>({
    queryKey: queryKey,
    queryFn: async () => {
      const currentTxid = currentTxidForQuery.value
      if (currentTxid === '' || !pageSource) pageSource = openPageSource()
      const page = await collectVisible(pageSource, currentTxid, visibleFilter())
      sparse.value = anySparse()
      await preloadLastCommentAuthors(page.posts)
      return toFeedResponse(page)
    },
    enabled: computed(() => enabled && (hasMore.value || currentTxidForQuery.value === '')),
    staleTime: 0,
    gcTime: 0,
    // Запрос идёт и без сети и сразу падает OfflineError: по умолчанию TanStack
    // ставил его на паузу, когда сеть пропадала на ходу, и новая вкладка
    // оставалась пустой — без спиннера, текста и сохранённой ленты.
    networkMode: 'always',
  })

  const { savedAt, restoring, scheduleSnapshot } = useFeedSnapshot({
    filtersStore,
    filters,
    address,
    allPosts,
    feedGeneration,
    currentTxidForQuery,
    error,
    onRestored() {
      hasMore.value = false
      hasSettled.value = true
    },
  })
  const { liveMode, newPostsCount, newPostsMore, resetCount, markLoaded } = useFeedUpdates({
    pages,
    enabled,
    isLoading,
    isLoadingMore,
    savedAt,
    allPosts,
    feedGeneration,
    sparse,
  })

  // Обновляем посты при получении данных
  watch(
    data,
    async (newData) => {
      const generation = feedGeneration.value
      const requestedTxid = currentTxidForQuery.value

      if (!newData?.data?.contents || !newData.feedPage) {
        // Пустой, но состоявшийся ответ — это «постов нет», а не «ещё грузим».
        if (newData) hasSettled.value = true
        // Связь вернулась, а свежая лента пуста — сохранённую убираем.
        if (newData && requestedTxid === '' && savedAt.value !== null) {
          savedAt.value = null
          allPosts.value = []
        }
        if (newData && currentTxidForQuery.value !== '') {
          // Если получили пустой ответ при загрузке следующей страницы, значит больше нет постов
          hasMore.value = false
          isLoadingMore.value = false
        }
        return
      }

      const newPosts: AdaptedPost[] = extractPostsFromResponse(newData)
      const contents = newData.data.contents
      /** Курсор, «есть ли дальше» и сколько скрыто — от источника страниц (feed-pager). */
      const info = newData.feedPage

      // Подгружаем контент оригиналов для репостов (мутирует newPosts на месте).
      await fetchAndMergeRepostOriginals(newPosts, contents)

      // За время догрузки оригиналов фильтр/вкладка могли смениться — тогда эта
      // страница относится к прошлой ленте и клеить её некуда (S16).
      if (generation !== feedGeneration.value) return

      // Порог репутации скрыл всю страницу: это не повтор, а поиск дальше.
      const allHidden = info.hidden > 0 && newPosts.length === 0
      hiddenTotal.value += info.hidden
      hiddenPages = allHidden ? hiddenPages + 1 : 0

      let postsToEnrich: AdaptedPost[]
      let nothingNew = false
      if (requestedTxid === '') {
        // Первая загрузка — заменяем все посты (и сохранённую ленту, если была).
        markLoaded()
        allPosts.value = newPosts
        savedAt.value = null
        postsToEnrich = newPosts
        pages.setHeight(Number(newData.data.height) || 0)
        repeatedPages = 0
        if (newPosts.length) scheduleSnapshot()
      } else {
        // Последующие — добавляем к существующим, фильтруя дубликаты по id.
        const existingIds = new Set(allPosts.value.map((p) => String(p.id)))
        const uniqueNewPosts = newPosts.filter((p) => !existingIds.has(String(p.id)))
        allPosts.value = [...allPosts.value, ...uniqueNewPosts]
        postsToEnrich = uniqueNewPosts
        nothingNew = !allHidden && uniqueNewPosts.length === 0
        if (!allHidden) repeatedPages = nothingNew ? repeatedPages + 1 : 0
      }

      // Подгружаем оценки текущего юзера и проставляем myVal в allPosts (fire-and-forget).
      if (authStore.address && postsToEnrich.length > 0) {
        enrichWithUserScores(postsToEnrich, allPosts.value, authStore.address)
      }

      // Курсор следующей страницы. Пришло меньше, чем просили, или курсор не
      // сдвинулся — лента кончилась (toRawPage).
      hasMore.value =
        info.more && info.cursor !== requestedTxid && repeatedPages < MAX_REPEATED_PAGES
      if (hasMore.value) lastTxid.value = info.cursor

      loadMoreError.value = null
      isLoadingMore.value = false
      hiddenPaused.value = allHidden && hasMore.value && hiddenPages >= MAX_HIDDEN_PAGES
      const searching = allHidden && hasMore.value && !hiddenPaused.value
      // Пока порог прячет всё, а лента ещё ищет, «Лента пуста» не показываем.
      if (!searching || allPosts.value.length > 0) hasSettled.value = true

      // Страница целиком из уже показанного или скрытого: лента не выросла, и
      // наблюдатель нового отчёта не пришлёт — следующую просим сами.
      if ((nothingNew && hasMore.value) || searching) void nextTick(() => loadMore())
    },
    { immediate: true }
  )

  /**
   * Загружает следующую порцию постов
   */
  const loadMore = async () => {
    if (isLoadingMore.value || !hasMore.value || isLoading.value || hiddenPaused.value) {
      return
    }
    // У сохранённой ленты нет продолжения: следующие страницы — когда будет связь.
    if (savedAt.value !== null) return

    isLoadingMore.value = true
    loadMoreError.value = null

    try {
      // Обновляем txid для следующего запроса
      currentTxidForQuery.value = lastTxid.value
      // Обновляем query key, что заставит useQuery выполнить новый запрос.
      // `refetch()` vue-query НЕ бросает — ошибку отдаёт в результате, поэтому
      // старый catch никогда не срабатывал и лента залипала в «загружаю» (V35).
      const result = await refetch()
      if (result?.isError) {
        loadMoreError.value = feedErrorText(result.error)
        isLoadingMore.value = false
      }
    } catch (err) {
      loadMoreError.value = feedErrorText(err)
      isLoadingMore.value = false
    }
  }

  /** Повтор последней неудавшейся догрузки страницы. */
  const retryLoadMore = async (): Promise<void> => {
    if (isLoadingMore.value) return
    loadMoreError.value = null
    await loadMore()
  }

  /** «Искать дальше»: порог долго скрывал всё — ищем следующие страницы. */
  const continueHidden = async (): Promise<void> => {
    hiddenPaused.value = false
    hiddenPages = 0
    await loadMore()
  }

  /**
   * Перезагружает ленту С ГОЛОВЫ. Кнопка «Обновить ленту» и WS-подтверждение
   * раньше дёргали `refetch()` напрямую — а он повторяет ТЕКУЩУЮ страницу N,
   * из-за чего только что подтверждённый пост не появлялся до перезагрузки (S17).
   */
  const refreshFeed = async (): Promise<void> => {
    feedGeneration.value += 1
    currentTxidForQuery.value = ''
    lastTxid.value = ''
    // Сохранённая лента остаётся на экране, пока не придёт свежая, и
    // догружать её дальше нечего.
    hasMore.value = savedAt.value === null
    isLoadingMore.value = false
    loadMoreError.value = null
    resetCount()
    resetHidden()
    await refetch()
  }

  const recheckLoadMore = useLoadMoreSentinel(
    computed(() => (hasMore.value ? loadMoreTrigger.value : null)),
    loadMore,
    threshold === undefined ? undefined : `${threshold}px 0px`
  )

  return {
    /** Все загруженные посты */
    allPosts: computed(() => allPosts.value),
    /** Загружается ли первая порция (или читается сохранённая лента) */
    isLoading: computed(() => isLoading.value || restoring.value > 0),
    /** Ответ по текущему фильтру разобран: до этого «пусто» показывать нельзя */
    hasSettled: computed(() => hasSettled.value),
    /** Загружается ли следующая порция */
    isLoadingMore: computed(() => isLoadingMore.value),
    /** Есть ли ошибка */
    error,
    /** Есть ли еще посты для загрузки */
    hasMore: computed(() => hasMore.value),
    /** Ref для элемента-триггера загрузки */
    loadMoreTrigger,
    /** Ошибка догрузки следующей страницы (лента при этом остаётся на экране) */
    loadMoreError: computed(() => loadMoreError.value),
    /** Функция для ручной загрузки следующей порции */
    loadMore,
    /** Повторить неудавшуюся догрузку страницы */
    retryLoadMore,
    /** Догрузить, если после показанной страницы триггер остался в зоне */
    recheckLoadMore,
    /** Перезагрузка ленты с головы (кнопка «Обновить», подтверждение по WS) */
    refetch: refreshFeed,
    /** Ленту на этом языке нода целыми страницами не собирает — посты приходят по одному. */
    sparse: computed(() => sparse.value),
    /** Порог репутации долго скрывал всё: лента ждёт «Искать дальше». */
    hiddenPaused: computed(() => hiddenPaused.value),
    /** Сколько постов скрыл порог репутации в этой ленте. */
    hiddenTotal: computed(() => hiddenTotal.value),
    /** «Искать дальше» после долгого ряда скрытых. */
    continueHidden,
    /** «Новые посты сразу» действует на этой ленте: новые встают наверх сами. */
    liveMode,
    /** Количество новых постов сверху (lentaunseen-lite); 0 — нет новых. */
    newPostsCount: computed(() => newPostsCount.value),
    /** Новых не меньше newPostsCount: дальше не смотрели. */
    newPostsMore: computed(() => newPostsMore.value),
    /** Показать новые посты: перезагрузить голову ленты + сбросить счётчик. */
    showNewPosts: refreshFeed,
    /** На экране сохранённая лента: когда сохранена, мс; null — лента свежая. */
    savedAt: computed(() => savedAt.value),
  }
}

import { ref, computed, watch, onMounted, onBeforeUnmount, type Ref } from 'vue'
import type { GetHierarchicalStripPost } from '@/types/rpc-responses/get-hierarchical-strip'
import { extractPostsFromResponse, type AdaptedPost } from '@/composables/use-feed'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { useFiltersStore } from '@/stores/filters-store'
import { isAppHidden, onAppForeground } from '@/helpers/common/app-foreground'
import { wsService } from '@/blockchain/ws'
import { collectVisible, toFeedResponse } from '@/composables/helpers/feed-pager'
import type { createFeedPages } from './feed-pages'
import {
  fetchAndMergeRepostOriginals,
  enrichWithUserScores,
  preloadLastCommentAuthors,
} from '@/composables/helpers/feed-enrichment'

/** Где «Новые посты сразу»: ленты по дате — главная, подписки, видео, аудио, статьи. */
const LIVE_TABS = new Set([1, 2, 3, 4, 5])

interface UpdateOptions {
  pages: ReturnType<typeof createFeedPages>
  enabled: boolean
  isLoading: Readonly<Ref<boolean>>
  isLoadingMore: Ref<boolean>
  savedAt: Ref<number | null>
  allPosts: Ref<AdaptedPost[]>
  feedGeneration: Ref<number>
  sparse: Ref<boolean>
}

export function useFeedUpdates({
  pages,
  enabled,
  isLoading,
  isLoadingMore,
  savedAt,
  allPosts,
  feedGeneration,
  sparse,
}: UpdateOptions) {
  const { openPageSource, visibleFilter } = pages
  const authStore = useAuthStore()
  const filtersStore = useFiltersStore()
  let disposed = false
  const inactive = () => disposed || !enabled || isAppHidden()
  // Счётчик новых постов сверху ленты (lentaunseen-lite): фоновая проверка головы
  // ленты vs отображаемой; пилюля «новые посты» в content-feed.
  const newPostsCount = ref<number>(0)
  // Счётчик — нижняя граница: просмотренные страницы целиком из новых, а до
  // показанного не дошли. На русском 20 постов набегает минут за 15, и после
  // любого перерыва кнопка всегда показывала ровно 20 — пишем «20+».
  const newPostsMore = ref(false)
  /** Когда голова ленты последний раз приходила с сервера — загрузкой или проверкой. */
  let lastNewPostsCheck = 0

  function resetCount() {
    newPostsCount.value = 0
    newPostsMore.value = false
  }

  function markLoaded() {
    lastNewPostsCheck = Date.now()
  }

  // «Новые посты сразу» (filtersStore.liveFeed): пост попадает в ленту ноды с
  // блоком (в Pocketnet — около минуты), поэтому голову ленты спрашиваем сразу
  // после нового блока (событие WebSocket прокси) и, на случай если сокета нет,
  // раз в LIVE_INTERVAL. Новые посты встают наверх все сразу: раньше — по
  // одному через полторы секунды, и пачка из блока «капала» ещё долго. Только
  // в лентах по дате: в «Лучшем» и «Обсуждаемом» наверху не новое. Новых
  // больше, чем на LIVE_MAX_PAGES страницах (лента долго стояла в фоне), —
  // пилюля, как без режима: иначе между ними и показанным осталась бы дыра.
  const LIVE_INTERVAL = 30_000
  /** После блока нода успевает разложить его посты по лентам. */
  const LIVE_BLOCK_DELAY = 2_000
  const LIVE_MAX_PAGES = 3
  const liveMode = computed<boolean>(
    () =>
      filtersStore.liveFeed &&
      !filtersStore.topFirst &&
      LIVE_TABS.has(Number(filtersStore.activeTab))
  )
  let liveChecking = false
  let liveTimer: ReturnType<typeof setInterval> | null = null
  let liveBlockTimer: ReturnType<typeof setTimeout> | null = null
  let stopBlockWatch: (() => void) | null = null
  /** Когда голову спрашивали последний раз — опрос по таймеру не дублирует проверку по блоку. */
  let lastLiveCheck = 0

  // На редком языке голову ищем перебором до ~10 с на ноде (date-feed.ts) —
  // не чаще раза в пять минут, и с пилюлей, и в «Новых постах сразу».
  const SPARSE_HEAD_GAP = 300_000
  let lastSparseHeadCheck = 0
  /** Пора ли снова спрашивать голову ленты; на редком языке — реже. */
  function headCheckDue(): boolean {
    if (!sparse.value) return true
    if (Date.now() - lastSparseHeadCheck < SPARSE_HEAD_GAP) return false
    lastSparseHeadCheck = Date.now()
    return true
  }

  interface NewPosts {
    /** От свежего к старому. */
    posts: AdaptedPost[]
    contents: GetHierarchicalStripPost[]
    /** Дошли до уже показанного поста; false — новых больше, чем просмотрели страниц. */
    complete: boolean
  }

  /**
   * Посты новее показанных: от головы ленты страницами, пока не встретится
   * уже показанный. Высота — текущая (0): у первой страницы она прежняя, и
   * постов новее неё нода бы не отдала. Ленту не меняет.
   */
  async function collectNewPosts(maxPages: number, generation: number): Promise<NewPosts | null> {
    const known = new Set(allPosts.value.map((p) => String(p.id)))
    const result: NewPosts = { posts: [], contents: [], complete: true }
    // Без прыжка через перерыв: за ним старые посты, а не новые.
    const source = openPageSource(true)
    const keep = visibleFilter()
    const collected = new Set<string>()
    let cursor = ''
    for (let i = 0; i < maxPages; i++) {
      // Скрытые порогом репутации — не новые; лишних страниц ради них не берём.
      const page = await collectVisible(source, cursor, keep, 1)
      if (inactive() || generation !== feedGeneration.value) return null
      const list = extractPostsFromResponse(toFeedResponse(page))
      for (const post of list) {
        const id = String(post.id)
        if (known.has(id)) return result
        if (collected.has(id)) continue
        collected.add(id)
        result.posts.push(post)
      }
      result.contents.push(...page.posts)
      cursor = page.cursor
      if (!page.more) return result
    }
    result.complete = false
    return result
  }

  /**
   * Фоновая проверка «появились ли новые посты сверху» — для пилюли со
   * счётчиком (`newPostsCount`). Ленту не меняет. В режиме «Новые посты
   * сразу» вместо неё checkLive.
   */
  // Возврат в окно или приложение тоже проверяет, но не чаще раза в минуту:
  // раньше лента запрашивалась на каждом переключении. В фоне не проверяем —
  // пилюлю там никто не видит, а телефон тратит сеть и батарею.
  const NEW_POSTS_MIN_GAP = 60_000
  const checkForNewPosts = async (): Promise<void> => {
    if (liveMode.value || isLoading.value || isLoadingMore.value) return
    // Сохранённая лента — не голова сети: новые посчитаются после свежей загрузки.
    if (savedAt.value !== null) return
    if (inactive()) return
    if (Date.now() - lastNewPostsCheck < NEW_POSTS_MIN_GAP) return
    if (!allPosts.value.length || !headCheckDue()) return
    const generation = feedGeneration.value
    lastNewPostsCheck = Date.now()
    try {
      const fresh = await collectNewPosts(1, generation)
      if (!fresh || inactive() || generation !== feedGeneration.value || liveMode.value) return
      newPostsCount.value = fresh.posts.length
      newPostsMore.value = !fresh.complete
    } catch {
      // Тихо игнорируем — фоновая проверка не должна шуметь.
    }
  }

  const checkLive = async (): Promise<void> => {
    if (!liveMode.value || liveChecking || isLoading.value) return
    if (savedAt.value !== null) return
    if (inactive()) return
    if (!allPosts.value.length || !headCheckDue()) return
    const generation = feedGeneration.value
    liveChecking = true
    lastLiveCheck = Date.now()
    try {
      const fresh = await collectNewPosts(LIVE_MAX_PAGES, generation)
      if (!fresh || inactive() || generation !== feedGeneration.value || !liveMode.value) return
      if (!fresh.complete) {
        newPostsCount.value = fresh.posts.length
        newPostsMore.value = true
        return
      }
      if (!fresh.posts.length) return
      await fetchAndMergeRepostOriginals(fresh.posts, fresh.contents)
      if (inactive() || generation !== feedGeneration.value || !liveMode.value) return
      await preloadLastCommentAuthors(fresh.contents)
      if (inactive() || generation !== feedGeneration.value || !liveMode.value) return
      // Пока шла догрузка, лента могла получить те же посты другим путём.
      const shown = new Set(allPosts.value.map((p) => String(p.id)))
      const added = fresh.posts.filter((p) => !shown.has(String(p.id)))
      if (!added.length) return
      allPosts.value = [...added, ...allPosts.value]
      if (authStore.address) enrichWithUserScores(added, allPosts.value, authStore.address)
    } catch {
      // Не вышло — спросим в следующий раз; фоновая проверка не шумит.
    } finally {
      liveChecking = false
    }
  }

  function stopLive(): void {
    if (liveTimer) clearInterval(liveTimer)
    liveTimer = null
    if (liveBlockTimer) clearTimeout(liveBlockTimer)
    liveBlockTimer = null
    stopBlockWatch?.()
    stopBlockWatch = null
  }

  watch(
    liveMode,
    (on) => {
      stopLive()
      if (!enabled || !on || typeof window === 'undefined') return
      resetCount()
      // Таймер — запасной путь: только если по блоку давно не спрашивали.
      liveTimer = setInterval(() => {
        if (Date.now() - lastLiveCheck >= LIVE_INTERVAL - 1_000) void checkLive()
      }, LIVE_INTERVAL)
      stopBlockWatch = wsService.on('block', () => {
        if (inactive()) return
        if (liveBlockTimer) clearTimeout(liveBlockTimer)
        liveBlockTimer = setTimeout(() => {
          liveBlockTimer = null
          void checkLive()
        }, LIVE_BLOCK_DELAY)
      })
      void checkLive()
    },
    { immediate: true }
  )

  /** Вернулись в окно или приложение — проверить сверху. */
  const onReturn = (): void => {
    if (inactive()) return
    void checkForNewPosts()
    void checkLive()
  }

  // Периодическая проверка новых постов + при возврате фокуса на вкладку.
  const NEW_POSTS_INTERVAL = 90_000
  let newPostsTimer: ReturnType<typeof setInterval> | null = null
  let stopForeground: (() => void) | undefined
  onMounted(() => {
    if (!enabled) return
    if (typeof window !== 'undefined') {
      stopForeground = onAppForeground(onReturn)
      newPostsTimer = setInterval(() => void checkForNewPosts(), NEW_POSTS_INTERVAL)
      window.addEventListener('focus', onReturn)
      document.addEventListener('visibilitychange', onReturn)
    }
  })
  onBeforeUnmount(() => {
    stopForeground?.()
    if (newPostsTimer) {
      clearInterval(newPostsTimer)
      newPostsTimer = null
    }
    stopLive()
    disposed = true
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
    }
  })

  return { liveMode, newPostsCount, newPostsMore, resetCount, markLoaded }
}

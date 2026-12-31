import { ref, onBeforeUnmount, onMounted, watch, type Ref } from 'vue'
import { torRoutingMode } from '@/helpers/tor/tor-gate'
import type { AdaptedPost } from '@/types/adapted-post'
import type { useFiltersStore } from '@/stores/filters-store'
import type { useFeedFilters } from './use-feed-filters'
import { isNetworkUnreachable } from '@/helpers/common/extract-error-message'
import { NoDirectNodesError } from '@/helpers/api/direct-nodes/node-pool'
import { isOfflineError, isOfflineNow } from '@nextgen/pocketnet/network'
import { isUnreachableError } from '@/helpers/api/reachability'
import { FEED_SNAPSHOT_POSTS, feedSnapshotAPI } from '@/db/apis/feed-snapshot-api'

/** Ленту не загрузить из-за связи (а не из-за ответа ноды): пора показать сохранённую. */
export function isConnectionFailure(err: unknown): boolean {
  return (
    (err as Error)?.name === 'TorNotReadyError' ||
    isOfflineNow() ||
    isOfflineError(err) ||
    isUnreachableError(err) ||
    isNetworkUnreachable(err) ||
    err instanceof NoDirectNodesError
  )
}

/** Через сколько после первой страницы сохранять её: успевают прийти свои оценки постов. */
const SNAPSHOT_DELAY_MS = 2_000

interface SnapshotOptions {
  filtersStore: ReturnType<typeof useFiltersStore>
  filters: ReturnType<typeof useFeedFilters>
  address: () => string
  allPosts: Ref<AdaptedPost[]>
  feedGeneration: Ref<number>
  currentTxidForQuery: Ref<string>
  error: Readonly<Ref<unknown>>
  onRestored: () => void
}

export function useFeedSnapshot({
  filtersStore,
  filters,
  address,
  allPosts,
  feedGeneration,
  currentTxidForQuery,
  error,
  onRestored,
}: SnapshotOptions) {
  const { buildContentTypes, buildAllTags, tabLanguages } = filters
  /**
   * На экране сохранённая лента (feed-snapshot-api), а не с сервера: связи нет.
   * Время сохранения, мс; null — лента свежая. Свежая первая страница её
   * заменяет, а догрузка и проверка новых сверху пока молчат.
   */
  const savedAt = ref<number | null>(null)
  /** Сколько чтений сохранённой ленты идёт сейчас. */
  const restoring = ref(0)
  let snapshotTimer: ReturnType<typeof setTimeout> | null = null
  let pendingSnapshot: (() => void) | null = null

  /**
   * Ключ сохранённой ленты: аккаунт, вкладка, языки и всё, что отбирает посты.
   * Категории — их тегами: так ключ не зависит от того, как категория названа.
   */
  function snapshotKey(): string {
    const langs = tabLanguages()
    return JSON.stringify([
      address(),
      Number(filtersStore.activeTab),
      filtersStore.topFirst,
      filtersStore.topFeedDepth,
      langs,
      filtersStore.minReputation ?? null,
      buildContentTypes(),
      langs.map((lang) => buildAllTags(lang)),
      ...(filtersStore.matchAllTags && filtersStore.selectedTags.length
        ? ['all', filtersStore.selectedTags, langs.map((lang) => filters.categoryFilterTags(lang))]
        : []),
      ...(filtersStore.excludedCategories.length
        ? [langs.map((lang) => buildAllTags(lang, true))]
        : []),
    ])
  }

  /** Сохранить первую страницу ленты чуть позже — со своими оценками постов. */
  function scheduleSnapshot(): void {
    if (snapshotTimer) clearTimeout(snapshotTimer)
    const generation = feedGeneration.value
    const key = snapshotKey()
    const account = address()
    pendingSnapshot = () => {
      if (generation !== feedGeneration.value || savedAt.value !== null) return
      // Свои неподтверждённые посты — не лента сети, их не сохраняем.
      const posts = allPosts.value
        .filter((p) => !p.pending && !p.txFailed)
        .slice(0, FEED_SNAPSHOT_POSTS)
      if (posts.length) void feedSnapshotAPI.save(account, key, posts)
    }
    snapshotTimer = setTimeout(flushSnapshot, SNAPSHOT_DELAY_MS)
  }

  /** Сохранить отложенное сейчас: из ленты ушли раньше, чем истекла пауза. */
  function flushSnapshot(): void {
    if (snapshotTimer) clearTimeout(snapshotTimer)
    snapshotTimer = null
    const save = pendingSnapshot
    pendingSnapshot = null
    save?.()
  }

  /** Первая страница не загрузилась из-за связи — показать сохранённую ленту. */
  let disposed = false
  async function restoreSnapshot(err: unknown, duringBootstrap = false): Promise<void> {
    if (currentTxidForQuery.value !== '' || allPosts.value.length > 0) return
    if (disposed || (!duringBootstrap && !isConnectionFailure(err))) return
    const generation = feedGeneration.value
    // Пока читаем, лента «грузится»: иначе на миг мелькнула бы ошибка.
    restoring.value += 1
    try {
      const key = snapshotKey()
      const snapshot = await feedSnapshotAPI.load(key)
      if (disposed || key !== snapshotKey()) return
      // Пока читали, лента могла смениться или загрузиться.
      if (!snapshot || generation !== feedGeneration.value) return
      if (allPosts.value.length > 0 || (!duringBootstrap && !error.value)) return
      allPosts.value = snapshot.posts
      savedAt.value = snapshot.savedAt
      onRestored()
    } finally {
      restoring.value -= 1
    }
  }

  // Первая страница не загрузилась из-за связи — сохранённая лента вместо ошибки.
  watch(error, (err) => {
    if (err) void restoreSnapshot(err)
  })

  onMounted(async () => {
    // A cold Tor start can take minutes. Let the live query replace the local
    // page when ready, without waiting for a bootstrap timeout.
    if ((await torRoutingMode()) === 'wait') await restoreSnapshot(null, true)
  })
  onBeforeUnmount(() => {
    disposed = true
    flushSnapshot()
  })
  return { savedAt, restoring, scheduleSnapshot }
}

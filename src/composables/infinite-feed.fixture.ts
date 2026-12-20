// Общие подмены и жизненный цикл ленты. Каждый тест монтирует свой экземпляр.
import { beforeEach, afterEach, vi } from 'vitest'
import { defineComponent, h, nextTick, reactive, ref, shallowRef } from 'vue'
import { mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'

const queryState = {
  data: shallowRef<unknown>(undefined),
  isLoading: ref(false),
  error: ref<unknown>(null),
  refetch: vi.fn<() => Promise<{ isError: boolean; error?: unknown }>>(),
  lastOptions: null as { queryFn?: () => Promise<unknown> } | null,
}

vi.mock('@tanstack/vue-query', () => ({
  useQuery: (options: { queryFn?: () => Promise<unknown> }) => {
    queryState.lastOptions = options
    return {
      data: queryState.data,
      isLoading: queryState.isLoading,
      error: queryState.error,
      refetch: queryState.refetch,
    }
  },
}))

// Адаптация ответа — отдельная зона ответственности; здесь важны только id.
vi.mock('./use-feed', () => ({
  extractPostsFromResponse: (resp: { data?: { contents?: Array<{ txid: string }> } }) =>
    (resp?.data?.contents ?? []).map((c) => ({ id: c.txid, txid: c.txid })),
}))

const mergeRepostOriginals = vi.fn<() => Promise<void>>(() => Promise.resolve())
const preloadAuthors = vi.fn<(contents: unknown) => Promise<void>>(() => Promise.resolve())
vi.mock('./helpers/feed-enrichment', () => ({
  fetchAndMergeRepostOriginals: () => mergeRepostOriginals(),
  enrichWithUserScores: vi.fn(),
  preloadLastCommentAuthors: (contents: unknown) => preloadAuthors(contents),
}))

vi.mock('./helpers/feed-queries', () => ({
  buildFeedQueryByTab: vi.fn(async () => ({ data: { contents: [] } })),
}))

// Лента по дате идёт через date-feed; здесь он прозрачен — отдаёт запрос
// вкладки целой страницей. Редкий язык — свои тесты ниже и date-feed.test.ts.
vi.mock('./helpers/date-feed', async () => {
  const queries = await import('./helpers/feed-queries')
  class SparseLanguageTimeout extends Error {
    constructor(readonly first: boolean) {
      super('timeout')
    }
  }
  return {
    SparseLanguageTimeout,
    isSparseFeed: vi.fn(() => false),
    fetchDatePage: vi.fn(async (ctx: { count: number }) => ({
      response: await queries.buildFeedQueryByTab(1, ctx as never),
      requested: ctx.count,
    })),
  }
})

// WebSocket прокси: тест сам объявляет новый блок.
const ws = vi.hoisted(() => {
  const handlers = new Set<() => void>()
  return {
    handlers,
    newBlock: () => handlers.forEach((h) => h()),
  }
})
vi.mock('@/blockchain/ws', () => ({
  wsService: {
    on: (event: string, handler: () => void) => {
      if (event !== 'block') return () => {}
      ws.handlers.add(handler)
      return () => ws.handlers.delete(handler)
    },
  },
}))

vi.mock('@/blockchain/store/auth-store', () => ({
  useAuthStore: () => ({ address: '', isUserAuthenticated: false }),
}))

// Сохранённые ленты — в памяти; сама база — db-apis.test.ts.
const snapshots = vi.hoisted(() => new Map<string, { savedAt: number; posts: unknown[] }>())
vi.mock('@/db/apis/feed-snapshot-api', () => ({
  FEED_SNAPSHOT_POSTS: 20,
  feedSnapshotAPI: {
    save: vi.fn(async (_account: string, key: string, posts: unknown[]) => {
      snapshots.set(key, { savedAt: Date.now(), posts: [...posts] })
    }),
    load: vi.fn(async (key: string) => snapshots.get(key) ?? null),
  },
}))

const filtersStore = reactive({
  activeTab: 1,
  topFirst: false,
  liveFeed: false,
  topFeedDepth: 10080,
  minReputation: null as number | null,
  selectedCategories: [] as string[],
  excludedCategories: [] as string[],
  selectedTags: [] as string[],
  matchAllTags: false,
  customCategories: [] as unknown[],
  allCategories: [] as unknown[],
  timeFilters: [{ id: 1, active: true }],
  sortFilters: [{ id: 1, active: true }],
  isInitialized: true,
  init: vi.fn(),
})
vi.mock('@/stores/filters-store', () => ({ useFiltersStore: () => filtersStore }))
const uiStore = reactive({
  language: 'ru',
  contentLanguage: 'ru',
  contentLanguages: ['ru'] as string[],
})
vi.mock('@/stores/ui-store', () => ({ useUIStore: () => uiStore }))

import { useInfiniteFeed } from './use-infinite-feed'
type FeedApi = ReturnType<typeof useInfiniteFeed>

// Каждый инстанс держит свой watcher на общем `queryState.data`, поэтому
// компоненты предыдущих тестов обязательно размонтировать — иначе они съедают
// одноразовые моки и портят следующий тест.
const mounted: VueWrapper[] = []

function mountFeed(): FeedApi {
  let api: FeedApi | null = null
  const harness = defineComponent({
    setup() {
      api = useInfiniteFeed({ initialLimit: 2, pageSize: 2 })
      return () => h('div')
    },
  })
  mounted.push(mount(harness, { attachTo: document.body }) as unknown as VueWrapper)
  return api as unknown as FeedApi
}

/** Страница так, как её отдаёт источник ленты: полная (2 из 2) — значит, есть дальше. */
function page(...txids: string[]) {
  return {
    data: { contents: txids.map((txid) => ({ txid })) },
    feedPage: { more: txids.length >= 2, cursor: txids[txids.length - 1] ?? '', hidden: 0 },
  }
}

/** Отдаёт ленте страницу так, как это сделал бы vue-query. */
async function deliver(resp: unknown): Promise<void> {
  queryState.data.value = resp
  await nextTick()
  await Promise.resolve()
  await nextTick()
}

export function unmountFeeds() {
  mounted.splice(0).forEach((w) => w.unmount())
}

afterEach(unmountFeeds)

beforeEach(() => {
  setActivePinia(createPinia())
  queryState.data.value = undefined
  queryState.isLoading.value = false
  queryState.error.value = null
  queryState.refetch.mockReset()
  queryState.refetch.mockResolvedValue({ isError: false })
  mergeRepostOriginals.mockReset()
  mergeRepostOriginals.mockImplementation(() => Promise.resolve())
  preloadAuthors.mockReset()
  preloadAuthors.mockImplementation(() => Promise.resolve())
  filtersStore.activeTab = 1
  filtersStore.liveFeed = false
  filtersStore.minReputation = null
  uiStore.contentLanguages = ['ru']
  snapshots.clear()
})

export {
  queryState,
  mergeRepostOriginals,
  preloadAuthors,
  ws,
  snapshots,
  filtersStore,
  uiStore,
  mountFeed,
  page,
  deliver,
}
export type { FeedApi }

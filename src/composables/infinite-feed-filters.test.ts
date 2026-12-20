import { describe, it, expect, afterEach, vi } from 'vitest'
import { nextTick } from 'vue'
import {
  queryState,
  filtersStore,
  uiStore,
  mountFeed,
  page,
  deliver,
} from './infinite-feed.fixture'
import { buildFeedQueryByTab } from './helpers/feed-queries'
import { fetchDatePage } from './helpers/date-feed'

describe('useInfiniteFeed - filters', () => {
  it('позднее восстановление тех же фильтров из базы сохраняет готовую ленту', async () => {
    const feed = mountFeed()
    await deliver(page('first', 'second'))
    filtersStore.selectedCategories = []
    filtersStore.excludedCategories = []
    filtersStore.selectedTags = []
    filtersStore.customCategories = []
    await nextTick()
    expect(feed.hasSettled.value).toBe(true)
    expect(feed.allPosts.value.map((post) => post.id)).toEqual(['first', 'second'])

    try {
      filtersStore.excludedCategories.push('c5')
      await nextTick()
      expect(feed.hasSettled.value).toBe(false)
      expect(feed.allPosts.value).toEqual([])
    } finally {
      filtersStore.excludedCategories = []
    }
  })

  it('делит наборы по лимиту ноды, объединяет повторы и проверяет все исключения', async () => {
    const included = Array.from({ length: 11 }, (_, i) => 'tag' + i)
    const excluded = Array.from({ length: 11 }, (_, i) => 'skip' + i)
    filtersStore.selectedTags = [...included, 'tag1']
    filtersStore.excludedCategories = ['custom_skip']
    filtersStore.allCategories = [{ id: 'custom_skip', tags: excluded }]
    filtersStore.customCategories = filtersStore.allCategories
    try {
      const feed = mountFeed()
      const rpc = vi.mocked(fetchDatePage)
      rpc.mockClear()
      for (const tags of [['skip10'], ['tag10']]) {
        rpc.mockResolvedValueOnce({
          response: {
            data: {
              contents: [
                { txid: 'repeat', time: 2 },
                { txid: tags[0], time: 1, t: tags },
              ],
            },
          },
          requested: 20,
        } as never)
      }
      const res = await queryState.lastOptions!.queryFn!()
      expect(rpc.mock.calls.map(([ctx]) => ctx.allTags)).toEqual([included.slice(0, 10), ['tag10']])
      expect(rpc.mock.calls[0]![0].excludedTags).toEqual(excluded.slice(0, 10))
      expect(res).toMatchObject({ data: { contents: [{ txid: 'repeat' }] } })
      await deliver(res)
      await feed.loadMore()
      expect(await queryState.lastOptions!.queryFn!()).toMatchObject({
        data: { contents: [{ txid: 'tag10' }] },
      })
    } finally {
      filtersStore.selectedTags = []
      filtersStore.excludedCategories = []
      filtersStore.allCategories = []
      filtersStore.customCategories = []
    }
  })

  it('все теги, любая категория и исключения проверяются поверх выдачи старой ноды', async () => {
    const rpc = vi.mocked(fetchDatePage)
    const tags = ['лес', ...Array.from({ length: 10 }, (_, i) => 'tag' + i)]
    filtersStore.selectedTags = [...tags, 'ЛЕС']
    filtersStore.selectedCategories = ['c1']
    filtersStore.excludedCategories = ['c2']
    filtersStore.allCategories = [
      { id: 'c1', tags: ['озеро', 'парк'] },
      { id: 'c2', tags: ['скрыть'] },
    ]
    try {
      const feed = mountFeed()
      await deliver(page('before'))
      filtersStore.matchAllTags = true
      await nextTick()
      expect(feed.allPosts.value).toEqual([])
      rpc.mockClear()
      rpc.mockResolvedValueOnce({
        response: {
          data: {
            contents: [
              { txid: 'partial', t: [...tags.slice(0, 10), 'парк'] },
              { txid: 'missing-category', t: tags },
              { txid: 'excluded', t: [...tags, 'парк', 'скрыть'] },
            ],
          },
        },
        requested: 3,
      } as never)
      rpc.mockResolvedValueOnce({
        response: {
          data: {
            contents: [
              { txid: 'match', t: [...tags.slice(1), encodeURIComponent('ЛЕС'), 'озеро'] },
            ],
          },
        },
        requested: 20,
      } as never)
      expect(await queryState.lastOptions!.queryFn!()).toMatchObject({
        data: { contents: [{ txid: 'match' }] },
      })
      const expected = [
        encodeURIComponent('лес'),
        ...tags.slice(1, 10).map((tag) => 'required:' + tag),
      ]
      expect(rpc.mock.calls.map(([ctx]) => ctx.allTags)).toEqual([expected, expected])
      expect(rpc.mock.calls[1]![0].currentTxid).toBe('excluded')
    } finally {
      filtersStore.matchAllTags = false
      filtersStore.selectedTags = []
      filtersStore.selectedCategories = []
      filtersStore.excludedCategories = []
      filtersStore.allCategories = []
    }
  })

  it('sends category and picked tags in lower case, like legacy', async () => {
    filtersStore.selectedCategories = ['c4', 'custom_x']
    filtersStore.allCategories = [{ id: 'c4', tags: ['криптовалюта'] }]
    filtersStore.selectedTags = ['Кофе']
    try {
      mountFeed()
      await queryState.lastOptions!.queryFn!()
      expect(vi.mocked(buildFeedQueryByTab).mock.lastCall![1].allTags).toEqual([
        encodeURIComponent('криптовалюта'),
        encodeURIComponent('кофе'),
      ])
    } finally {
      filtersStore.selectedCategories = []
      filtersStore.allCategories = []
      filtersStore.selectedTags = []
    }
  })
  describe('несколько языков', () => {
    /** Лента языка по дате: посты от новых к старым. */
    function byLanguage(posts: Record<string, Array<[string, number]>>) {
      vi.mocked(fetchDatePage).mockImplementation(async (ctx) => {
        const list = posts[ctx.lang] ?? []
        const start = ctx.currentTxid ? list.findIndex(([id]) => id === ctx.currentTxid) + 1 : 0
        const contents = list
          .slice(start, start + ctx.count)
          .map(([txid, time]) => ({ txid, time, l: ctx.lang }))
        return { response: { data: { contents, height: 7 } }, requested: ctx.count } as never
      })
    }

    afterEach(() => {
      vi.mocked(fetchDatePage).mockImplementation(async (ctx: { count: number }) => ({
        response: (await buildFeedQueryByTab(1, ctx as never)) as never,
        requested: ctx.count,
      }))
    })

    it('у каждого языка своя лента, посты — вперемешку по дате, следующая страница продолжает', async () => {
      uiStore.contentLanguages = ['ru', 'en']
      byLanguage({
        ru: [
          ['r1', 90],
          ['r2', 70],
          ['r3', 40],
        ],
        en: [
          ['e1', 80],
          ['e2', 30],
        ],
      })
      const feed = mountFeed()
      vi.mocked(fetchDatePage).mockClear()
      const first = await queryState.lastOptions!.queryFn!()
      await deliver(first)
      // Страница — 2 поста: дальше без нового запроса не узнать, чей пост свежее.
      expect(feed.allPosts.value.map((p) => p.id)).toEqual(['r1', 'e1'])
      const langs = vi.mocked(fetchDatePage).mock.calls.map(([ctx]) => ctx.lang)
      expect(langs).toEqual(['ru', 'en'])

      await feed.loadMore()
      await deliver(await queryState.lastOptions!.queryFn!())
      await feed.loadMore()
      await deliver(await queryState.lastOptions!.queryFn!())
      expect(feed.allPosts.value.map((p) => p.id)).toEqual(['r1', 'e1', 'r2', 'r3', 'e2'])
    })

    it('«Подписки» — одним запросом на всех языках', async () => {
      uiStore.contentLanguages = ['ru', 'en']
      filtersStore.activeTab = 2
      mountFeed()
      const tab = vi.mocked(buildFeedQueryByTab)
      tab.mockClear()
      await queryState.lastOptions!.queryFn!()
      expect(tab).toHaveBeenCalledTimes(1)
      expect(tab.mock.lastCall![0]).toBe(2)
    })
  })

  describe('«Репутация авторов»', () => {
    const rated = (...rows: Array<[string, number]>) => ({
      data: {
        contents: rows.map(([txid, reputation]) => ({
          txid,
          address: `P${txid}`,
          userprofile: { reputation },
        })),
      },
    })

    it('посты авторов ниже порога не попадают в ленту; мало осталось — следующие страницы', async () => {
      filtersStore.minReputation = 100
      const tab = vi.mocked(buildFeedQueryByTab)
      tab.mockClear()
      tab
        .mockResolvedValueOnce(rated(['a', 5], ['b', 3]) as never)
        .mockResolvedValueOnce(rated(['c', 500], ['d', 7]) as never)
      const feed = mountFeed()
      await deliver(await queryState.lastOptions!.queryFn!())
      expect(feed.allPosts.value.map((p) => p.id)).toEqual(['c'])
      expect(tab.mock.calls.map(([, ctx]) => ctx.currentTxid)).toEqual(['', 'b'])
      expect(feed.hiddenTotal.value).toBe(3)
      expect(feed.hasMore.value).toBe(true)
    })

    it('порог прячет всё — лента ищет сама, потом ждёт «Искать дальше»', async () => {
      filtersStore.minReputation = 100
      const feed = mountFeed()
      const hiddenPage = (cursor: string) => ({
        data: { contents: [] },
        feedPage: { more: true, cursor, hidden: 10 },
      })
      await deliver(hiddenPage('h1'))
      // Пока ищет, «Лента пуста» не показывается.
      expect(feed.hasSettled.value).toBe(false)
      await nextTick()
      expect(queryState.refetch).toHaveBeenCalledTimes(1)

      await deliver(hiddenPage('h2'))
      await nextTick()
      expect(queryState.refetch).toHaveBeenCalledTimes(2)
      await deliver(hiddenPage('h3'))
      await nextTick()
      expect(queryState.refetch).toHaveBeenCalledTimes(2)
      expect(feed.hiddenPaused.value).toBe(true)
      expect(feed.hasSettled.value).toBe(true)
      expect(feed.hasMore.value).toBe(true)

      // Наблюдатель за низом ленты сам не ищет — только кнопка.
      feed.recheckLoadMore()
      await feed.loadMore()
      expect(queryState.refetch).toHaveBeenCalledTimes(2)
      await feed.continueHidden()
      expect(queryState.refetch).toHaveBeenCalledTimes(3)
      expect(feed.hiddenPaused.value).toBe(false)
    })

    it('в «Подписках» порог не действует', async () => {
      filtersStore.minReputation = 100
      filtersStore.activeTab = 2
      vi.mocked(buildFeedQueryByTab).mockResolvedValueOnce(rated(['a', 5], ['b', 3]) as never)
      const feed = mountFeed()
      await deliver(await queryState.lastOptions!.queryFn!())
      expect(feed.allPosts.value.map((p) => p.id)).toEqual(['a', 'b'])
    })
  })
})

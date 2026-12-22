import { describe, it, expect, vi } from 'vitest'
import { nextTick } from 'vue'
import {
  queryState,
  mergeRepostOriginals,
  preloadAuthors,
  filtersStore,
  mountFeed,
  page,
  deliver,
} from './infinite-feed.fixture'
import { feedErrorText } from './use-infinite-feed'
import { NoDirectNodesError } from '@/helpers/api/direct-nodes/node-pool'
import { t } from '@/i18n'
import { buildFeedQueryByTab } from './helpers/feed-queries'
import { SparseLanguageTimeout, fetchDatePage, isSparseFeed } from './helpers/date-feed'

describe('useInfiniteFeed - pages', () => {
  it('asks the next pages at the block height of the first one, like the old client', async () => {
    const feed = mountFeed()
    const strip = vi.mocked(buildFeedQueryByTab)
    strip.mockClear()
    await queryState.lastOptions!.queryFn!()
    expect(strip.mock.lastCall![1].height).toBe(0)

    await deliver({
      data: { height: 4089777, contents: [{ txid: 'a' }, { txid: 'b' }] },
      feedPage: { more: true, cursor: 'b', hidden: 0 },
    })
    await feed.loadMore()
    await queryState.lastOptions!.queryFn!()
    expect(strip.mock.lastCall![1]).toMatchObject({ currentTxid: 'b', height: 4089777 })
  })

  it('a page of nothing but repeats asks for the next by itself; three in a row end the feed', async () => {
    const feed = mountFeed()
    await deliver(page('a', 'b'))
    await feed.loadMore()
    expect(queryState.refetch).toHaveBeenCalledTimes(1)

    await deliver(page('b', 'a'))
    await nextTick()
    expect(queryState.refetch).toHaveBeenCalledTimes(2)
    expect(feed.hasMore.value).toBe(true)

    await deliver(page('a', 'b'))
    await nextTick()
    expect(queryState.refetch).toHaveBeenCalledTimes(3)

    await deliver(page('b', 'a'))
    await nextTick()
    expect(queryState.refetch).toHaveBeenCalledTimes(3)
    expect(feed.hasMore.value).toBe(false)
  })

  it('a rare language: one post per request, with a note; a page of one is not the end', async () => {
    const feed = mountFeed()
    vi.mocked(fetchDatePage).mockResolvedValueOnce({ response: page('x'), requested: 1 } as never)
    vi.mocked(isSparseFeed).mockReturnValueOnce(true)
    const response = await queryState.lastOptions!.queryFn!()
    expect(feed.sparse.value).toBe(true)

    await deliver(response)
    expect(feed.hasMore.value).toBe(true)
  })

  it('the node found no next post in a rare language: words, not the SQL error', () => {
    expect(feedErrorText(new SparseLanguageTimeout(true))).toBe(t('postCard.sparseLanguageNone'))
    expect(feedErrorText(new SparseLanguageTimeout(false))).toBe(t('postCard.sparseLanguageGap'))
  })

  it('keeps the loaded feed and surfaces the reason when a page fails (V35)', async () => {
    const feed = mountFeed()
    await deliver(page('a', 'b'))
    expect(feed.allPosts.value).toHaveLength(2)
    expect(feed.hasMore.value).toBe(true)

    // vue-query отдаёт ошибку в результате, а не бросает.
    queryState.refetch.mockResolvedValueOnce({ isError: true, error: new Error('node down') })
    await feed.loadMore()

    expect(feed.isLoadingMore.value).toBe(false)
    expect(feed.loadMoreError.value).toBe('node down')
    expect(feed.allPosts.value).toHaveLength(2)
  })

  it('no node answered directly: the error says so in words, not as the raw English error', async () => {
    const feed = mountFeed()
    await deliver(page('a', 'b'))
    queryState.refetch.mockResolvedValueOnce({ isError: true, error: new NoDirectNodesError() })
    await feed.loadMore()

    expect(feed.loadMoreError.value).toBe(t('settings.network.statusNoNodes'))
    expect(feedErrorText(new NoDirectNodesError())).not.toMatch(/Pocketnet nodes/)
    // Остальные ошибки — их текстом, без «Error:» впереди.
    expect(feedErrorText(new Error('node down'))).toBe('node down')
  })

  it('retries the failed page and clears the error on success (V35)', async () => {
    const feed = mountFeed()
    await deliver(page('a', 'b'))
    queryState.refetch.mockResolvedValueOnce({ isError: true, error: new Error('node down') })
    await feed.loadMore()
    expect(feed.loadMoreError.value).toBe('node down')

    const retry = feed.retryLoadMore()
    await deliver(page('c', 'd'))
    await retry

    expect(feed.loadMoreError.value).toBeNull()
    expect(feed.allPosts.value.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('drops a page that belongs to the previous filter (S16)', async () => {
    const feed = mountFeed()
    await deliver(page('a', 'b'))

    // Ответ приходит, но догрузка оригиналов репостов «зависает» — за это
    // время пользователь переключает вкладку.
    // Резолвер держим в объекте: присваивание внутри колбэка TS не отслеживает,
    // и обычная переменная осталась бы сужённой до null.
    const gate: { release?: () => void } = {}
    mergeRepostOriginals.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          gate.release = resolve
        })
    )
    queryState.data.value = page('c', 'd')
    await nextTick()

    filtersStore.activeTab = 3
    await nextTick()
    expect(feed.allPosts.value).toHaveLength(0)

    gate.release?.()
    await nextTick()
    await Promise.resolve()
    await nextTick()

    // Страница старой вкладки не должна «воскресить» ленту.
    expect(feed.allPosts.value).toHaveLength(0)
  })

  it('refreshes from the head instead of repeating the current page (S17)', async () => {
    const feed = mountFeed()
    await deliver(page('a', 'b'))
    await feed.loadMore()
    await deliver(page('c', 'd'))
    expect(feed.allPosts.value).toHaveLength(4)

    const refreshed = feed.refetch()
    await deliver(page('e', 'f'))
    await refreshed

    // Голова перезапрошена: лента заменена, а не дополнена.
    expect(feed.allPosts.value.map((p) => p.id)).toEqual(['e', 'f'])
    expect(feed.hasMore.value).toBe(true)
  })

  it('the page request resolves only after last-comment authors have names', async () => {
    mountFeed()
    const contents = [{ txid: 'a', lastComment: { address: 'PCommenter' } }]
    vi.mocked(buildFeedQueryByTab).mockResolvedValueOnce({ data: { contents } } as never)
    const gate: { release?: () => void } = {}
    preloadAuthors.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          gate.release = resolve
        })
    )

    let resolved = false
    const request = queryState.lastOptions!.queryFn!().then((response) => {
      resolved = true
      return response
    })
    await vi.waitFor(() => expect(preloadAuthors).toHaveBeenCalledWith(contents))
    await Promise.resolve()
    // Пока имена не пришли, лента крутит загрузку, а не рисует адреса.
    expect(resolved).toBe(false)

    gate.release?.()
    await expect(request).resolves.toMatchObject({ data: { contents } })
  })

  it('asks for a page three screens before the end; a short page that leaves the trigger in the zone is followed by the next one', async () => {
    const observers: Array<{ report: IntersectionObserverCallback; margin?: string }> = []
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(report: IntersectionObserverCallback, init?: IntersectionObserverInit) {
          observers.push({ report, margin: init?.rootMargin })
        }
        observe(): void {}
        disconnect(): void {}
      }
    )
    const inZone = (isIntersecting: boolean): void =>
      observers[observers.length - 1]!.report(
        [{ isIntersecting } as IntersectionObserverEntry],
        {} as IntersectionObserver
      )
    try {
      const feed = mountFeed()
      await deliver(page('a', 'b'))
      feed.loadMoreTrigger.value = document.createElement('div')
      await nextTick()
      await nextTick()
      expect(observers[observers.length - 1]!.margin).toBe(`${window.innerHeight * 3}px 0px`)

      inZone(true)
      expect(queryState.refetch).toHaveBeenCalledTimes(1)
      await deliver(page('c', 'd'))

      // Наблюдатель молчит: триггер не выходил из зоны. Проверка после показа догружает.
      feed.recheckLoadMore()
      expect(queryState.refetch).toHaveBeenCalledTimes(2)
      await deliver(page('e', 'f'))

      inZone(false)
      feed.recheckLoadMore()
      expect(queryState.refetch).toHaveBeenCalledTimes(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

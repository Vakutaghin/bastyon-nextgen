import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { setAppActiveForTests } from '@/helpers/common/app-foreground'
import {
  unmountFeeds,
  queryState,
  ws,
  filtersStore,
  mountFeed,
  page,
  deliver,
} from './infinite-feed.fixture'
import type { FeedApi } from './infinite-feed.fixture'
import { buildFeedQueryByTab } from './helpers/feed-queries'
import { fetchDatePage, isSparseFeed } from './helpers/date-feed'

describe('useInfiniteFeed - updates', () => {
  it('returning to the app peeks for new posts at most once a minute, never in background', async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] })
    try {
      mountFeed()
      await deliver(page('a', 'b'))
      const peek = vi.mocked(buildFeedQueryByTab)
      peek.mockClear()

      // Лента только что пришла: возврат в окно её не перезапрашивает.
      window.dispatchEvent(new Event('focus'))
      expect(peek).not.toHaveBeenCalled()

      vi.setSystemTime(1_000_000 + 61_000)
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
      window.dispatchEvent(new Event('focus'))
      expect(peek).not.toHaveBeenCalled()
      hidden.mockRestore()

      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('focus'))
      expect(peek).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('the pill counts new posts down to the shown one; a page of only new ones is a lower bound', async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] })
    const peek = vi.mocked(buildFeedQueryByTab)
    try {
      const feed = mountFeed()
      await deliver(page('a', 'b'))

      vi.setSystemTime(1_000_000 + 61_000)
      peek.mockResolvedValueOnce(page('n2', 'n1', 'a', 'b') as never)
      window.dispatchEvent(new Event('focus'))
      await vi.waitFor(() => expect(feed.newPostsCount.value).toBe(2))
      expect(feed.newPostsMore.value).toBe(false)

      // Перерыв дольше, чем набегает страница: все 20 новые, до показанного не дошли.
      vi.setSystemTime(1_000_000 + 122_000)
      peek.mockResolvedValueOnce(page(...Array.from({ length: 20 }, (_, i) => `m${i}`)) as never)
      window.dispatchEvent(new Event('focus'))
      await vi.waitFor(() => expect(feed.newPostsCount.value).toBe(20))
      expect(feed.newPostsMore.value).toBe(true)

      // «Показать» — лента с головы, счётчик и «+» сброшены.
      await feed.showNewPosts()
      expect(feed.newPostsCount.value).toBe(0)
      expect(feed.newPostsMore.value).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('ответ фоновой проверки прошлой вкладки не меняет счетчик новой ленты', async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] })
    try {
      const feed = mountFeed()
      await deliver(page('a', 'b'))
      let finish!: () => void
      vi.mocked(buildFeedQueryByTab).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve(page('new', 'a') as never)
          })
      )
      vi.setSystemTime(1_061_000)
      window.dispatchEvent(new Event('focus'))
      filtersStore.activeTab = 2
      await nextTick()
      await deliver(page('other'))
      finish()
      await flushPromises()
      expect(feed.newPostsCount.value).toBe(0)
      expect(feed.newPostsMore.value).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  describe('«Новые посты сразу»', () => {
    const ids = (feed: FeedApi): string[] => feed.allPosts.value.map((p) => String(p.id))
    const flush = async (): Promise<void> => {
      // Проверка сверху идёт через источник страниц (feed-pager) — с запасом шагов.
      for (let i = 0; i < 20; i++) await Promise.resolve()
    }

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('skips polling while the app is backgrounded before WebView visibility changes', async () => {
      filtersStore.liveFeed = true
      mountFeed()
      await deliver(page('a', 'b'))
      const peek = vi.mocked(fetchDatePage)
      peek.mockClear()
      setAppActiveForTests(false)
      try {
        ws.newBlock()
        await vi.advanceTimersByTimeAsync(90_000)
        expect(peek).not.toHaveBeenCalled()
      } finally {
        setAppActiveForTests(true)
      }
      await flush()
      expect(peek).toHaveBeenCalledTimes(1)
    })

    it('does not continue fetching after the feed closes during a slow page', async () => {
      filtersStore.liveFeed = true
      mountFeed()
      await deliver(page('a', 'b'))
      const peek = vi.mocked(buildFeedQueryByTab)
      peek.mockClear()
      let finish!: () => void
      peek.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve(page(...Array.from({ length: 20 }, (_, i) => 'n' + i)) as never)
          })
      )
      window.dispatchEvent(new Event('focus'))
      unmountFeeds()
      finish()
      await flush()
      expect(peek).toHaveBeenCalledTimes(1)
    })

    it('twenty mount cycles leave no block subscriptions or polling behind', async () => {
      filtersStore.liveFeed = true
      for (let i = 0; i < 20; i++) {
        mountFeed()
        await deliver(page('a', 'b'))
        ws.newBlock()
        unmountFeeds()
        expect(ws.handlers.size).toBe(0)
      }
      await flush()
      const peek = vi.mocked(fetchDatePage)
      peek.mockClear()
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(180_000)
      expect(peek).not.toHaveBeenCalled()
    })

    it('shows an overlapping post only once across two live pages', async () => {
      filtersStore.liveFeed = true
      const feed = mountFeed()
      await deliver(page('a', 'b'))
      const fresh = Array.from({ length: 20 }, (_, i) => 'n' + i)
      vi.mocked(buildFeedQueryByTab)
        .mockResolvedValueOnce(page(...fresh) as never)
        .mockResolvedValueOnce(page('n19', 'a') as never)
      window.dispatchEvent(new Event('focus'))
      await vi.waitFor(() => expect(ids(feed)).toEqual([...fresh, 'a', 'b']))
    })

    it('new posts go on top all at once, the newest first', async () => {
      filtersStore.liveFeed = true
      const feed = mountFeed()
      await deliver(page('a', 'b'))
      vi.mocked(buildFeedQueryByTab).mockResolvedValueOnce(page('n2', 'n1', 'a') as never)

      window.dispatchEvent(new Event('focus'))
      await flush()
      // Пачка из блока — вся сразу, а не по посту в полторы секунды.
      expect(ids(feed)).toEqual(['n2', 'n1', 'a', 'b'])
      // Голову спросили от последнего блока, а не на высоте первой страницы.
      expect(vi.mocked(fetchDatePage).mock.lastCall![0]).toMatchObject({
        currentTxid: '',
        height: 0,
      })
      expect(feed.newPostsCount.value).toBe(0)
    })

    it('a new block: the head is asked right after it, the timer does not repeat it', async () => {
      // Опрос по таймеру сверяется с часами — их тоже ведёт тест.
      vi.useRealTimers()
      vi.useFakeTimers({
        toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
      })
      filtersStore.liveFeed = true
      const feed = mountFeed()
      await deliver(page('a', 'b'))
      const peek = vi.mocked(fetchDatePage)
      peek.mockClear()

      // Блок пришёл через 20 с после открытия: голову спрашиваем, не дожидаясь опроса.
      await vi.advanceTimersByTimeAsync(20_000)
      vi.mocked(buildFeedQueryByTab).mockResolvedValueOnce(page('n1', 'a') as never)
      ws.newBlock()
      await vi.advanceTimersByTimeAsync(2_000)
      await flush()
      expect(peek).toHaveBeenCalledTimes(1)
      expect(ids(feed)).toEqual(['n1', 'a', 'b'])

      // Опрос на 30-й секунде — через 10 с после проверки по блоку — лишний.
      await vi.advanceTimersByTimeAsync(10_000)
      expect(peek).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(30_000)
      expect(peek).toHaveBeenCalledTimes(2)
    })

    it('the live mode off — new blocks are not followed', async () => {
      filtersStore.liveFeed = true
      mountFeed()
      await deliver(page('a', 'b'))
      filtersStore.liveFeed = false
      await nextTick()
      expect(ws.handlers.size).toBe(0)
    })

    it('polls every half a minute and never in the best-first feed', async () => {
      filtersStore.liveFeed = true
      mountFeed()
      await deliver(page('a', 'b'))
      const peek = vi.mocked(fetchDatePage)
      peek.mockClear()

      await vi.advanceTimersByTimeAsync(30_000)
      expect(peek).toHaveBeenCalledTimes(1)

      filtersStore.topFirst = true
      await nextTick()
      await vi.advanceTimersByTimeAsync(60_000)
      expect(peek).toHaveBeenCalledTimes(1)
      filtersStore.topFirst = false
    })

    it('more new posts than three pages: the pill instead of a gap in the feed', async () => {
      filtersStore.liveFeed = true
      const feed = mountFeed()
      await deliver(page('a', 'b'))
      let n = 0
      // Каждый раз полная страница из 20 незнакомых: до показанного не дойти.
      const fresh = (): unknown => page(...Array.from({ length: 20 }, () => `n${n++}`))
      vi.mocked(buildFeedQueryByTab).mockImplementation(async () => fresh() as never)
      try {
        window.dispatchEvent(new Event('focus'))
        await vi.waitFor(() => expect(feed.newPostsCount.value).toBe(60))
        // Не меньше 60: дальше не смотрели — кнопка пишет «60+».
        expect(feed.newPostsMore.value).toBe(true)
        await vi.advanceTimersByTimeAsync(5_000)
        expect(ids(feed)).toEqual(['a', 'b'])
      } finally {
        vi.mocked(buildFeedQueryByTab).mockImplementation(
          async () => ({ data: { contents: [] } }) as never
        )
      }
    })

    it('a rare language: the head without a jump over a break, at most once in five minutes', async () => {
      filtersStore.liveFeed = true
      mountFeed()
      vi.mocked(isSparseFeed).mockReturnValue(true)
      try {
        await queryState.lastOptions!.queryFn!()
        await deliver(page('a', 'b'))
        const peek = vi.mocked(fetchDatePage)
        peek.mockClear()

        window.dispatchEvent(new Event('focus'))
        await flush()
        expect(peek).toHaveBeenCalledTimes(1)
        expect(peek.mock.lastCall![1]).toEqual({ jump: false })

        window.dispatchEvent(new Event('focus'))
        await vi.advanceTimersByTimeAsync(60_000)
        expect(peek).toHaveBeenCalledTimes(1)
      } finally {
        vi.mocked(isSparseFeed).mockReturnValue(false)
      }
    })
  })
})

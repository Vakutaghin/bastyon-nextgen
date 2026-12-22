import { describe, it, expect, vi } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import {
  unmountFeeds,
  queryState,
  snapshots,
  uiStore,
  mountFeed,
  page,
  deliver,
} from './infinite-feed.fixture'
import { OfflineError } from '@nextgen/pocketnet/network'
import { UnreachableError } from '@/helpers/api/reachability'
import { feedSnapshotAPI } from '@/db/apis/feed-snapshot-api'

describe('useInfiniteFeed - snapshot', () => {
  describe('сохранённая лента', () => {
    /** Лента загрузилась и закрыта: первая страница сохранена. */
    async function saveFirstPage(...txids: string[]): Promise<void> {
      mountFeed()
      await deliver(page(...txids))
      unmountFeeds()
      queryState.data.value = undefined
    }

    it('without a network the first page shows the saved feed; the fresh one replaces it', async () => {
      await saveFirstPage('a', 'b')
      expect(snapshots.size).toBe(1)

      const feed = mountFeed()
      queryState.error.value = new OfflineError('feed')
      await flushPromises()
      expect(feed.allPosts.value.map((p) => p.id)).toEqual(['a', 'b'])
      expect(feed.savedAt.value).toBeGreaterThan(0)
      expect(feed.hasSettled.value).toBe(true)
      // Продолжения у сохранённой ленты нет: догрузка не идёт.
      expect(feed.hasMore.value).toBe(false)
      await feed.loadMore()
      expect(queryState.refetch).not.toHaveBeenCalled()

      // Сеть вернулась — свежая первая страница вместо сохранённой.
      queryState.error.value = null
      await deliver(page('c', 'd'))
      expect(feed.allPosts.value.map((p) => p.id)).toEqual(['c', 'd'])
      expect(feed.savedAt.value).toBeNull()
      expect(feed.hasMore.value).toBe(true)
    })

    it('while the saved feed is read, the feed is loading — the error does not flash', async () => {
      await saveFirstPage('a', 'b')
      const load = vi.mocked(feedSnapshotAPI.load)
      const read = load.getMockImplementation()!
      let release: () => void = () => {}
      load.mockImplementationOnce(async (key: string) => {
        await new Promise<void>((resolve) => (release = resolve))
        return read(key)
      })
      const feed = mountFeed()
      queryState.error.value = new OfflineError('feed')
      await nextTick()
      expect(feed.isLoading.value).toBe(true)

      release()
      await flushPromises()
      expect(feed.isLoading.value).toBe(false)
      expect(feed.allPosts.value).toHaveLength(2)
    })

    it('connected but no Bastyon server answers — the saved feed too', async () => {
      await saveFirstPage('a', 'b')
      const feed = mountFeed()
      queryState.error.value = new UnreachableError('feed')
      await flushPromises()
      expect(feed.allPosts.value.map((p) => p.id)).toEqual(['a', 'b'])
    })

    it('an error from the node itself shows the error, not the saved feed', async () => {
      await saveFirstPage('a', 'b')
      const feed = mountFeed()
      queryState.error.value = new Error('node said no')
      await flushPromises()
      expect(feed.allPosts.value).toEqual([])
      expect(feed.savedAt.value).toBeNull()
    })

    it('another feed has its own saved page; a feed never saved stays an error', async () => {
      await saveFirstPage('a', 'b')
      uiStore.contentLanguages = ['en']
      const feed = mountFeed()
      queryState.error.value = new OfflineError('feed')
      await flushPromises()
      expect(feed.allPosts.value).toEqual([])
    })

    it('"Refresh" over the saved feed keeps it until the fresh one arrives', async () => {
      await saveFirstPage('a', 'b')
      const feed = mountFeed()
      queryState.error.value = new OfflineError('feed')
      await flushPromises()

      await feed.refetch()
      expect(queryState.refetch).toHaveBeenCalledTimes(1)
      expect(feed.allPosts.value.map((p) => p.id)).toEqual(['a', 'b'])
      expect(feed.hasMore.value).toBe(false)
    })

    it('the fresh feed came back empty: the saved one goes away', async () => {
      await saveFirstPage('a', 'b')
      const feed = mountFeed()
      queryState.error.value = new OfflineError('feed')
      await flushPromises()

      queryState.error.value = null
      await deliver({ data: { contents: [] }, feedPage: null })
      expect(feed.allPosts.value).toEqual([])
      expect(feed.savedAt.value).toBeNull()
    })
  })
})

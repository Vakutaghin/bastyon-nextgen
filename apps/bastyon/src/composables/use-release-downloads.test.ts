import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appFetch } from '@/helpers/api/fetch-strategies'
import { useReleaseDownloads } from './use-release-downloads'

vi.mock('@/helpers/api/fetch-strategies', () => ({ appFetch: vi.fn() }))

const fetch = vi.mocked(appFetch)
const day = 86_400_000
const cacheKey = 'bastyon.release-downloads.v1'
const cleanups: (() => void)[] = []
const clientApp = defineComponent({
  setup() {
    const { data } = useReleaseDownloads()
    return () => h('span', data.value?.total ?? '')
  },
})

function start(client = new QueryClient()) {
  const wrapper = mount(clientApp, {
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]] },
  })
  cleanups.push(() => wrapper.unmount())
  return wrapper
}

function release(id: number, count: number) {
  return { assets: [{ id, download_count: count }] }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  localStorage.removeItem(cacheKey)
  fetch.mockReset()
})

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  vi.useRealTimers()
})

describe('release downloads', () => {
  it('sums every page once for both sidebars and persists the complete result across launches', async () => {
    const first = Array.from({ length: 100 }, (_, i) => release(i, 1))
    fetch.mockResolvedValueOnce(Response.json(first)).mockResolvedValueOnce(
      Response.json([
        first[99],
        {
          prerelease: true,
          assets: [
            { id: 100, download_count: 2 },
            { id: 101, download_count: 3 },
          ],
        },
        { assets: [] },
      ])
    )
    const client = new QueryClient()
    const desktop = start(client)
    const mobile = start(client)
    await flushPromises()
    expect(desktop.text()).toBe('105')
    expect(mobile.text()).toBe('105')
    expect(fetch.mock.calls.map(([url]) => new URL(String(url)).search)).toEqual([
      '?per_page=100&page=1',
      '?per_page=100&page=2',
    ])
    expect(start().text()).toBe('105')
    await flushPromises()
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('refreshes an open app as soon as its stored total is a day old', async () => {
    localStorage.setItem(cacheKey, JSON.stringify({ total: 8, updatedAt: Date.now() - day + 1000 }))
    fetch.mockResolvedValueOnce(Response.json([release(1, 12)]))
    const app = start()
    expect(app.text()).toBe('8')
    await vi.advanceTimersByTimeAsync(999)
    expect(fetch).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await flushPromises()
    expect(app.text()).toBe('12')
  })

  it('keeps the old count and timestamp when a later page fails', async () => {
    const previous = JSON.stringify({ total: 42, updatedAt: Date.now() - day })
    localStorage.setItem(cacheKey, previous)
    fetch
      .mockResolvedValueOnce(Response.json(Array.from({ length: 100 }, (_, i) => release(i, 9))))
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
    const app = start()
    await flushPromises()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(app.text()).toBe('42')
    expect(localStorage.getItem(cacheKey)).toBe(previous)
  })

  it('shows no invented zero when neither cache nor GitHub has a valid count', async () => {
    localStorage.setItem(cacheKey, 'broken')
    fetch.mockResolvedValueOnce(Response.json([{ assets: [{ id: 1 }] }]))
    const app = start()
    await flushPromises()
    expect(app.text()).toBe('')
    expect(localStorage.getItem(cacheKey)).toBe('broken')
  })
})

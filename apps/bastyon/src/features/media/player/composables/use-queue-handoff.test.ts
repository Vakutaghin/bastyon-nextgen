// Ролик из очереди на Android: адреса следующих — заранее, хвост для
// ExoPlayer — только из известных; вернулись после ухода вперёд — очередь на
// том ролике, позиция запомнена, открывается его пост.

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

const m = vi.hoisted(() => ({
  prefetch: vi.fn(),
  known: new Set<string>(),
  save: vi.fn(async () => {}),
  openCurrent: vi.fn(),
}))

vi.mock('@/services/media/background-media-controller', () => ({ isAndroidNative: true }))
vi.mock('@/services/media/native-handoff', () => ({
  prefetchStreams: m.prefetch,
  resolvedTail: (upcoming: { url: string; title: string }[]) => {
    const tail = []
    for (const item of upcoming) {
      if (!m.known.has(item.url)) break
      tail.push({ url: `${item.url}.m3u8`, title: item.title })
    }
    return tail
  },
}))
vi.mock('@/db/apis/video-progress-api', () => ({ videoProgressAPI: { save: m.save } }))
vi.mock('@/composables/use-playback', async () => {
  const { usePlaybackQueueStore } = await import('@/stores/playback-queue-store')
  return { usePlayback: () => ({ queue: usePlaybackQueueStore(), openCurrent: m.openCurrent }) }
})

import { usePlaybackQueueStore } from '@/stores/playback-queue-store'
import { useQueueHandoff } from './use-queue-handoff'

const item = (id: string) => ({
  id,
  type: 'video' as const,
  url: `peertube://h/${id}`,
  title: id,
  artist: 'Автор',
  address: 'PA',
  cover: null,
  duration: 300,
})

function mountWith(url: string) {
  let api: ReturnType<typeof useQueueHandoff> | null = null
  const wrapper = mount(
    defineComponent({
      setup() {
        api = useQueueHandoff(() => url)
        return () => h('div')
      },
    })
  )
  return { wrapper, api: api! }
}

describe('useQueueHandoff', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    m.prefetch.mockClear()
    m.save.mockClear()
    m.openCurrent.mockClear()
    m.known = new Set()
  })

  it('играет текущий ролик очереди — следующие заранее; хвост — до первого неизвестного адреса', async () => {
    const queue = usePlaybackQueueStore()
    queue.play([item('a'), item('b'), item('c')], 0)
    const { wrapper, api } = mountWith('peertube://h/a')
    await flushPromises()
    expect(m.prefetch).toHaveBeenCalledWith(
      [expect.objectContaining({ id: 'b' }), expect.objectContaining({ id: 'c' })],
      10
    )
    m.known.add('peertube://h/b')
    expect(api.queueTail()).toEqual([{ url: 'peertube://h/b.m3u8', title: 'b' }])
    wrapper.unmount()

    // Плеер не того ролика (лента рядом с очередью) — очереди ему не давать.
    const other = mountWith('peertube://h/zzz')
    expect(other.api.queueTail()).toEqual([])
    other.wrapper.unmount()
  })

  it('ExoPlayer ушёл на два вперёд — очередь там, позиция запомнена, пост открыт', async () => {
    const queue = usePlaybackQueueStore()
    queue.play([item('a'), item('b'), item('c')], 0)
    const { wrapper, api } = mountWith('peertube://h/a')
    m.known.add('peertube://h/b')
    m.known.add('peertube://h/c')
    expect(api.queueTail()).toHaveLength(2)
    api.onNativeAdvanced(2, 41, true)
    expect(queue.current?.id).toBe('c')
    expect(m.save).toHaveBeenCalledWith(expect.any(String), 41, 300)
    expect(m.openCurrent).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
  it('VP-16: поздняя позиция старого плейлиста не меняет новую очередь', async () => {
    const queue = usePlaybackQueueStore()
    queue.play([item('a'), item('b')], 0)
    const { wrapper, api } = mountWith('peertube://h/a')
    m.known.add('peertube://h/b')
    await flushPromises()
    expect(api.queueTail()).toHaveLength(1)
    queue.play([item('x'), item('y')], 0)
    api.onNativeAdvanced(1, 41, true)
    wrapper.unmount()
    expect(queue.current?.id).toBe('x')
    expect(m.save).not.toHaveBeenCalled()
    expect(m.openCurrent).not.toHaveBeenCalled()
  })

  it.each([0, 0.5, 2])('VP-16: позиция %s за пределами реально переданных роликов', (index) => {
    const queue = usePlaybackQueueStore()
    queue.play([item('a'), item('b'), item('c')])
    const { wrapper, api } = mountWith(item('a').url)
    m.known.add(item('b').url)
    expect(api.queueTail()).toHaveLength(1)
    api.onNativeAdvanced(index, 25, true)
    expect(queue.current?.id).toBe('a')
    expect(m.openCurrent).not.toHaveBeenCalled()
    expect(m.save).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('VP-16: пересозданная очередь с тем же URL игнорирует старый индекс', () => {
    const queue = usePlaybackQueueStore()
    const list = [item('a'), item('b')]
    queue.play(list)
    const { wrapper, api } = mountWith(item('a').url)
    m.known.add(item('b').url)
    expect(api.queueTail()).toHaveLength(1)
    queue.play(list)
    api.onNativeAdvanced(1, 25, true)
    expect(queue.current?.id).toBe('a')
    expect(m.openCurrent).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([false, true])(
    'после перехода в фоне передает точную позицию короткого видео и play=%s',
    async (play) => {
      const queue = usePlaybackQueueStore()
      queue.play([item('a'), { ...item('short'), duration: 12 }])
      const { api, wrapper } = mountWith(item('a').url)
      m.known.add(item('short').url)
      expect(api.queueTail()).toHaveLength(1)
      api.onNativeAdvanced(1, 3.5, play)
      expect(queue.current?.id).toBe('short')
      expect(queue.takeNativeStart()).toEqual({ position: 3.5, play })
      expect(queue.takeNativeStart()).toBeNull()
      wrapper.unmount()
    }
  )
  it('переход от ролика к треку оставляет позицию мини-плееру', () => {
    const queue = usePlaybackQueueStore()
    queue.play([item('a'), { ...item('song'), type: 'audio' }])
    const { api, wrapper } = mountWith(item('a').url)
    m.known.add(item('song').url)
    expect(api.queueTail()).toHaveLength(1)
    api.onNativeAdvanced(1, 9, false)
    expect(queue.current?.id).toBe('song')
    expect(m.save).not.toHaveBeenCalled()
    expect(m.openCurrent).not.toHaveBeenCalled()
    expect(queue.takeNativeStart()).toEqual({ position: 9, play: false })
    wrapper.unmount()
  })
})

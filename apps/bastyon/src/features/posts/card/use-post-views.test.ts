// Просмотры под видеопостом: из описания видеосервера, у эфира — зрители сейчас.

import { effectScope, nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'

import type { PeerTubeVideoInfo } from '@/helpers/api/peertube-api'
import { usePostViews } from './use-post-views'

const POINTER = 'peertube://peertube14.pocketnet.app/6a0b1c2d-1111-2222-3333-444455556666'
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function info(fields: Partial<PeerTubeVideoInfo>): PeerTubeVideoInfo {
  return { id: 1, uuid: 'u', name: 'n', ...fields }
}

describe('usePostViews', () => {
  it('берёт просмотры ролика с его сервера', async () => {
    const find = vi.fn(async (_host: string, _id: string) => info({ views: 1234 }))
    const { count, live } = usePostViews(() => POINTER, find)
    await flush()
    expect(find).toHaveBeenCalledWith(
      'peertube14.pocketnet.app',
      '6a0b1c2d-1111-2222-3333-444455556666'
    )
    expect(count.value).toBe(1234)
    expect(live.value).toBe(false)
  })

  it('показывает доступные разрешения без повторов и сбрасывает их при смене поста', async () => {
    const url = ref(POINTER)
    const files = [240, 0, 720, 240].map((id) => ({
      resolution: { id, label: id + 'p' },
      fileUrl: 'https://example.org/' + id + '.mp4',
      size: id * 1000,
    }))
    const find = vi.fn(async () => info({ files }))
    const { downloadQualities } = usePostViews(() => url.value, find)
    await flush()
    expect(downloadQualities.value.map((q) => [q.height, q.size])).toEqual([
      [720, 720000],
      [240, 240000],
    ])
    expect(find).toHaveBeenCalledTimes(1)
    url.value = ''
    await nextTick()
    expect(downloadQualities.value).toEqual([])
  })

  it('у прямого эфира — сколько смотрят сейчас', async () => {
    const find = vi.fn(async (_host: string, _id: string) =>
      info({ isLive: true, views: 900, viewers: 12 })
    )
    const { count, live } = usePostViews(() => POINTER, find)
    await flush()
    expect(count.value).toBe(12)
    expect(live.value).toBe(true)
  })

  it('обновляет зрителей в открытом эфире и прекращает опрос после перехода к записи', async () => {
    const scope = effectScope()
    const find = vi
      .fn()
      .mockResolvedValueOnce(info({ isLive: true, viewers: 17, views: 901 }))
      .mockResolvedValueOnce(info({ isLive: true, viewers: 24 }))
      .mockResolvedValue(info({ isLive: false, views: 918 }))
    vi.useFakeTimers()
    try {
      const state = scope.run(() =>
        usePostViews(
          () => POINTER,
          find,
          () => true
        )
      )!
      await vi.advanceTimersByTimeAsync(0)
      expect(state.count.value).toBe(17)
      await vi.advanceTimersByTimeAsync(60_000)
      expect(state.count.value).toBe(24)
      await vi.advanceTimersByTimeAsync(120_000)
      expect(state.count.value).toBe(918)
      expect(state.live.value).toBe(false)
      expect(find).toHaveBeenCalledTimes(3)
    } finally {
      scope.stop()
      vi.useRealTimers()
    }
  })

  it('после закрытия поста больше не запрашивает аудиторию', async () => {
    const scope = effectScope()
    const find = vi.fn().mockResolvedValue(info({ isLive: true, viewers: 17 }))
    vi.useFakeTimers()
    try {
      scope.run(() =>
        usePostViews(
          () => POINTER,
          find,
          () => true
        )
      )
      await vi.advanceTimersByTimeAsync(0)
      scope.stop()
      await vi.advanceTimersByTimeAsync(120_000)
      expect(find).toHaveBeenCalledTimes(1)
    } finally {
      scope.stop()
      vi.useRealTimers()
    }
  })

  it('ноль, ошибка и не ролик PeerTube — без счётчика', async () => {
    const zero = usePostViews(
      () => POINTER,
      vi.fn(async (_host: string, _id: string) => info({ views: 0 }))
    )
    const failed = usePostViews(
      () => POINTER,
      vi.fn(async (_host: string, _id: string): Promise<PeerTubeVideoInfo> => {
        throw new Error('404')
      })
    )
    const find = vi.fn(async (_host: string, _id: string) => info({ views: 5 }))
    const other = usePostViews(() => 'https://youtube.com/watch?v=x', find)
    await flush()
    expect(zero.count.value).toBeNull()
    expect(failed.count.value).toBeNull()
    expect(other.count.value).toBeNull()
    expect(find).not.toHaveBeenCalled()
  })

  it('ответ по прежней ссылке после смены ролика не показывается', async () => {
    const url = ref(POINTER)
    let release: (v: PeerTubeVideoInfo) => void = () => {}
    const find = vi
      .fn(async (_host: string, _id: string): Promise<PeerTubeVideoInfo> => info({ views: 7 }))
      .mockImplementationOnce(() => new Promise((resolve) => (release = resolve)))
    const { count } = usePostViews(() => url.value, find)
    await vi.waitFor(() => expect(find).toHaveBeenCalledTimes(1))
    url.value = 'peertube://peertube14.pocketnet.app/other'
    await nextTick()
    await flush()
    release(info({ views: 999 }))
    await flush()
    expect(count.value).toBe(7)
  })
})

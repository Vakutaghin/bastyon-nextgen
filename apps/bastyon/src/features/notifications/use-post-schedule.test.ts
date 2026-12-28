import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { PendingPost } from '@/stores/pending-posts-store'
import { usePostSchedule } from './use-post-schedule'

function post(id: string, scheduledAt?: number): PendingPost {
  return {
    id,
    address: 'PTest',
    message: id,
    caption: '',
    type: 'share',
    images: [],
    tags: [],
    createdAt: Date.now(),
    expiresAt: (scheduledAt ?? Date.now()) + 3600000,
    scheduledAt,
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('Календарь и песочные часы', () => {
  it('показывает ближайшие первыми и переносит посты в часы без открытия списка', async () => {
    vi.useFakeTimers()
    const now = Date.now()
    const posts = ref([
      post('later', now + 2000),
      post('now'),
      post('soon', now + 1000),
      post('due', now),
    ])
    const scope = effectScope()
    const { groups } = scope.run(() => usePostSchedule(posts))!
    const ids = (list: PendingPost[]) => list.map((item) => item.id)
    expect(ids(groups.value.waiting)).toEqual(['now', 'due'])
    expect(ids(groups.value.scheduled)).toEqual(['soon', 'later'])
    await vi.advanceTimersByTimeAsync(1000)
    expect(ids(groups.value.waiting)).toEqual(['now', 'soon', 'due'])
    expect(ids(groups.value.scheduled)).toEqual(['later'])
    await vi.advanceTimersByTimeAsync(1000)
    expect(groups.value.waiting).toHaveLength(4)
    expect(groups.value.scheduled).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
    scope.stop()
  })

  it('перестраивает таймер при смене списка, учитывает дальние даты и выход из сна', async () => {
    vi.useFakeTimers()
    const now = Date.now()
    const future = now + 40 * 86400000
    const posts = ref([post('far', future)])
    const scope = effectScope()
    const { groups, refreshSchedule } = scope.run(() => usePostSchedule(posts))!
    await vi.advanceTimersByTimeAsync(2_147_483_647)
    expect(groups.value.scheduled).toHaveLength(1)
    posts.value = [post('other', Date.now() + 3000)]
    await nextTick()
    expect(vi.getTimerCount()).toBe(1)
    vi.setSystemTime(future)
    refreshSchedule()
    expect(groups.value.waiting[0]?.id).toBe('other')
    posts.value = [post('next', future + 10000)]
    await nextTick()
    expect(vi.getTimerCount()).toBe(1)
    scope.stop()
    expect(vi.getTimerCount()).toBe(0)
  })
})

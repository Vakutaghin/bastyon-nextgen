import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { useNotificationList } from './use-notification-list'

const store = reactive({
  list: [
    ...Array.from({ length: 21 }, (_, index) => ({ id: 'vote-' + index, type: 'rating' })),
    { id: 'follow', type: 'subscribe' },
  ],
  unreadList: [{ id: 'follow', type: 'subscribe' }],
  loadCommentScores: vi.fn(),
  enrichVisible: vi.fn(async () => {}),
  checkAnswered: vi.fn(),
  hideAllNotifications: vi.fn(),
})
vi.mock('@/stores/notifications-store', () => ({ useNotificationsStore: () => store }))

afterEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('Список уведомлений', () => {
  it('показывает по 20, удаляет весь выбранный раздел и сохраняет соседний', async () => {
    const open = ref(true)
    const scope = effectScope()
    try {
      const panel = scope.run(() => useNotificationList(() => open.value))!
      expect(panel.list.value).toHaveLength(20)
      expect(panel.unreadByCategory.value.subscribers).toBe(1)
      panel.showMore()
      expect(panel.list.value).toHaveLength(22)
      panel.setFilter('ratings')
      expect(panel.list.value).toHaveLength(20)
      panel.onClearAll()
      expect(store.hideAllNotifications).toHaveBeenCalledWith(
        store.list.slice(0, 21).map((item) => item.id)
      )
      panel.showMore()
      expect(panel.list.value).toHaveLength(21)
      open.value = false
      await nextTick()
      expect(panel.list.value).toHaveLength(20)
    } finally {
      scope.stop()
    }
  })

  it('обновляет оценки только у открытого списка и убирает таймер при размонтировании', async () => {
    vi.useFakeTimers()
    const open = ref(false)
    const scope = effectScope()
    try {
      scope.run(() => useNotificationList(() => open.value))
      expect(store.loadCommentScores).not.toHaveBeenCalled()
      open.value = true
      await nextTick()
      expect(store.checkAnswered).toHaveBeenCalledTimes(1)
      store.loadCommentScores.mockClear()
      vi.advanceTimersByTime(60000)
      expect(store.loadCommentScores).toHaveBeenCalledTimes(1)
      open.value = false
      await nextTick()
      vi.advanceTimersByTime(60000)
      expect(store.loadCommentScores).toHaveBeenCalledTimes(1)
      open.value = true
      await nextTick()
      expect(vi.getTimerCount()).toBe(1)
    } finally {
      scope.stop()
    }
    expect(vi.getTimerCount()).toBe(0)
  })
})

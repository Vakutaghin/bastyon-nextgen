import { afterEach, describe, it, expect, vi } from 'vitest'
import { effectScope, nextTick, reactive } from 'vue'
import { usePostStatus } from './use-post-status'
import type { Post } from './post-card.types'

const dismiss = vi.hoisted(() => vi.fn())
vi.mock('@/stores/pending-posts-store', () => ({ usePendingPostsStore: () => ({ dismiss }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/helpers/common/date-formatter', () => ({ formatDateTimeFull: () => '' }))
const post = (): Post => ({
  id: 1,
  txid: 'a'.repeat(64),
  timestamp: new Date().toISOString(),
  author: { address: 'PWriter', name: 'Writer', reputation: 1, letter: 'W' },
  pending: true,
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('Статус публикации', () => {
  it('снимает время запланированной публикации по таймеру и при замене записи', async () => {
    vi.useFakeTimers()
    const props = reactive({ post: { ...post(), scheduledAt: Date.now() + 3000 } })
    const scope = effectScope()
    const state = scope.run(() => usePostStatus(props))!
    expect(state.pendingLabel.value).toBe('postMsg.txScheduled')
    vi.advanceTimersByTime(3000)
    expect(state.pendingLabel.value).toBe('postMsg.txPending')
    props.post.scheduledAt = Date.now() + 5000
    await nextTick()
    expect(state.pendingLabel.value).toBe('postMsg.txScheduled')
    scope.stop()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('выводит тип доступа и убирает только запись после неудачи по txid', () => {
    const props = reactive({ post: { ...post(), settings: { f: '1' } } })
    const scope = effectScope()
    const state = scope.run(() => usePostStatus(props))!
    expect(state.visibilityLabel.value).toBe('postCard.visibility.subscribers')
    props.post.settings.f = '0'
    expect(state.visibilityLabel.value).toBeNull()
    state.dismissFailed()
    expect(dismiss).not.toHaveBeenCalled()
    props.post.txFailed = true
    state.dismissFailed()
    expect(dismiss).toHaveBeenCalledWith(props.post.txid)
    scope.stop()
  })
})

// X9/V32: pending-оценки привязаны к адресу — reset останавливает поллинг,
// poll не шлёт getpagescores(postIds_A, B).

import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  updatePost: vi.fn(),
  auth: { getUserAddress: 'PA' as string | null },
  getActiveByUser: vi.fn(async () => [
    { shareId: 'tx1', ratingValue: 5, expiresAt: Date.now() + 60_000 },
  ]),
  cleanupExpired: vi.fn(async () => {}),
  rpc: vi.fn<(p: { parameters: unknown[] }) => Promise<unknown[]>>(async () => []),
}))
vi.mock('@/stores', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('@/stores/posts-store', () => ({
  usePostsStore: () => ({
    getPostByShareId: () => ({ scoreCnt: 2, scoreSum: 9 }),
    updatePost: mocks.updatePost,
  }),
}))
vi.mock('@/db/apis/post-rating-pending-api', () => ({
  postRatingPendingAPI: {
    getActiveByUser: mocks.getActiveByUser,
    cleanupExpired: mocks.cleanupExpired,
    addPending: vi.fn(async () => {}),
    markSubmitted: vi.fn(async () => {}),
    markConfirmed: vi.fn(async () => {}),
    markFailed: vi.fn(async () => {}),
  },
}))
vi.mock('@/helpers/api/request', () => ({ rpcCallArrayWithAuth: mocks.rpc }))

import { Capacitor } from '@capacitor/core'
import { resetAppForegroundForTests, setAppActiveForTests } from '@/helpers/common/app-foreground'
import { usePendingRatingsStore } from './pending-ratings-store'

describe('pending-ratings-store × смена аккаунта', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
    mocks.auth.getUserAddress = 'PA'
    mocks.rpc.mockClear()
  })
  afterEach(() => {
    usePendingRatingsStore().reset()
    vi.useRealTimers()
  })

  it('пропускает пустые оценки и учитывает повторный ответ только один раз', async () => {
    const store = usePendingRatingsStore()
    await store.init()
    mocks.rpc.mockResolvedValueOnce(
      [0, '0', null, 1.5, 6, true].map((value) => ({ posttxid: 'tx1', value }))
    )
    await store.poll()
    await vi.advanceTimersByTimeAsync(0)
    expect(store.getPendingValue('tx1')).toBe(5)
    expect(mocks.updatePost).not.toHaveBeenCalled()
    mocks.rpc.mockResolvedValueOnce(Array(2).fill({ posttxid: 'tx1', value: '5' }))
    await store.poll()
    expect(store.count).toBe(0)
    expect(mocks.updatePost).toHaveBeenCalledTimes(1)
    expect(mocks.updatePost).toHaveBeenCalledWith('tx1', { myVal: 5, scoreCnt: 3, scoreSum: 14 })
  })

  it('init поднимает оценки адреса и запускает поллинг; reset останавливает его', async () => {
    const store = usePendingRatingsStore()
    await store.init()
    expect(store.count).toBe(1)
    expect(store.initedForAddress).toBe('PA')

    await vi.advanceTimersByTimeAsync(5_000)
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.rpc.mock.calls[0]![0].parameters).toEqual([['tx1'], 'PA', []])

    store.reset()
    expect(store.count).toBe(0)
    await vi.advanceTimersByTimeAsync(15_000)
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
  })

  it('свёрнутое мобильное приложение не опрашивает; вернулись — спрашивает сразу', async () => {
    const native = vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true)
    try {
      const store = usePendingRatingsStore()
      await store.init()
      setAppActiveForTests(false)
      await vi.advanceTimersByTimeAsync(30_000)
      expect(mocks.rpc).not.toHaveBeenCalled()

      setAppActiveForTests(true)
      await vi.advanceTimersByTimeAsync(0)
      expect(mocks.rpc).toHaveBeenCalledTimes(1)
    } finally {
      native.mockRestore()
      resetAppForegroundForTests()
    }
  })

  it('poll не уходит с postIds прежнего аккаунта под новым адресом', async () => {
    const store = usePendingRatingsStore()
    await store.init()
    mocks.auth.getUserAddress = 'PB' // адрес сменился, reset ещё не дошёл
    await vi.advanceTimersByTimeAsync(5_000)
    expect(mocks.rpc).not.toHaveBeenCalled()

    // Повторный init для B перечитывает IDB под его адресом.
    await store.init()
    expect(store.initedForAddress).toBe('PB')
    expect(mocks.getActiveByUser).toHaveBeenLastCalledWith('PB')
  })
})

describe('pending-ratings-store × порядок записей IDB (N10)', () => {
  it('markFailed ждёт незавершённый add — строка не остаётся фантомным pending', async () => {
    setActivePinia(createPinia())
    mocks.auth.getUserAddress = 'PA'
    const { postRatingPendingAPI } = await import('@/db/apis/post-rating-pending-api')
    const calls: string[] = []
    let releaseAdd: () => void = () => {}
    vi.mocked(postRatingPendingAPI.addPending).mockImplementationOnce(
      () =>
        new Promise((r) => {
          releaseAdd = () => {
            calls.push('add')
            r({} as never)
          }
        })
    )
    vi.mocked(postRatingPendingAPI.markFailed).mockImplementationOnce(async () => {
      calls.push('markFailed')
    })
    const store = usePendingRatingsStore()
    void store.add('tx9', 5, 60_000)
    const failed = store.markFailed('tx9', 'boom')
    await new Promise((r) => setTimeout(r, 0))
    expect(calls).toEqual([]) // markFailed не обогнал add
    releaseAdd()
    await failed
    expect(calls).toEqual(['add', 'markFailed'])
    expect(store.count).toBe(0)
  })
})

it('поздний отказ по оценке старого аккаунта не удаляет голос нового за тот же пост', async () => {
  setActivePinia(createPinia())
  const { postRatingPendingAPI } = await import('@/db/apis/post-rating-pending-api')
  const store = usePendingRatingsStore()
  mocks.auth.getUserAddress = 'PB'
  try {
    await store.init()
    await store.markFailed('tx1', 'error', 'PA')
    expect(postRatingPendingAPI.markFailed).toHaveBeenCalledWith({
      userAddress: 'PA',
      shareId: 'tx1',
      reason: 'error',
    })
    expect(store.getPendingValue('tx1')).toBe(5)
  } finally {
    store.reset()
  }
})

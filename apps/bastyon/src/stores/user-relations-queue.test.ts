import { mocks, confirmed, node } from './user-relations-fixture'
import { useUserRelationsStore } from './user-relations-store'
import { describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { UserError } from '@/helpers/common/user-error'
import { notifyTransactionSettled } from '@/blockchain/core/transactions/broadcast-events'
describe('нажатие до блока прошлой транзакции', () => {
  it('подписался и сразу отписался: кнопка сразу «подписаться», отписка уходит после блока', async () => {
    mocks.subscribeUser.mockResolvedValueOnce('txSub')
    mocks.unsubscribeUser.mockResolvedValueOnce('txUnsub')
    const store = useUserRelationsStore()
    await store.subscribe('PFriend')

    await expect(store.setSubscription('PFriend', 'none')).resolves.toBe('queued')
    expect(store.isSubscribed('PFriend')).toBe(false)
    expect(store.isSubscribePending('PFriend')).toBe(false)
    expect(mocks.unsubscribeUser).not.toHaveBeenCalled()

    confirmed('txSub')
    await vi.waitFor(() => expect(mocks.unsubscribeUser).toHaveBeenCalledWith('PFriend'))
    expect(store.isSubscribed('PFriend')).toBe(false)
  })

  it('передумал ещё раз до блока — после блока ничего не уходит', async () => {
    mocks.subscribeUser.mockResolvedValueOnce('txSub')
    const store = useUserRelationsStore()
    await store.subscribe('PFriend')
    await store.unsubscribe('PFriend')
    await store.subscribe('PFriend')
    expect(store.isSubscribed('PFriend')).toBe(true)

    confirmed('txSub')
    await Promise.resolve()
    expect(mocks.subscribeUser).toHaveBeenCalledTimes(1)
    expect(mocks.unsubscribeUser).not.toHaveBeenCalled()
  })

  it('отложенная транзакция не ушла — кнопка как в цепочке, человеку сказано почему', async () => {
    mocks.subscribeUser.mockResolvedValueOnce('txSub')
    mocks.unsubscribeUser.mockRejectedValueOnce(new UserError('нет монет'))
    const store = useUserRelationsStore()
    await store.subscribe('PFriend')
    await store.unsubscribe('PFriend')

    confirmed('txSub')
    await vi.waitFor(() => expect(mocks.toastError).toHaveBeenCalled())
    expect(mocks.toastError.mock.calls[0]?.[0].message).toContain('нет монет')
    expect(store.isSubscribed('PFriend')).toBe(true)
  })

  it('транзакция за час не попала в блок — сверка с нодой решает, слать ли отложенное', async () => {
    mocks.subscribeUser.mockResolvedValueOnce('txSub')
    mocks.unsubscribeUser.mockResolvedValueOnce('txUnsub')
    const store = useUserRelationsStore()
    await store.subscribe('PFriend')
    await store.unsubscribe('PFriend')

    // Подписки в цепочке нет — отписываться не от чего.
    node({ subscribes: [] })
    notifyTransactionSettled('txSub', false)
    await vi.waitFor(() =>
      expect(mocks.rpcCall).toHaveBeenCalledWith(
        expect.objectContaining({ method: 'getusersubscribes' })
      )
    )
    await Promise.resolve()
    expect(mocks.unsubscribeUser).not.toHaveBeenCalled()
    expect(store.isSubscribed('PFriend')).toBe(false)
  })

  it('очередь переживает перезапуск и уходит, когда первая транзакция уже в цепочке', async () => {
    mocks.subscribeUser.mockResolvedValueOnce('txSub')
    const first = useUserRelationsStore()
    await first.subscribe('PFriend')
    await first.unsubscribe('PFriend')
    first.reset()

    setActivePinia(createPinia())
    mocks.unsubscribeUser.mockResolvedValueOnce('txUnsub')
    node({ subscribes: [{ adddress: 'PFriend' }] })
    const store = useUserRelationsStore()
    await store.init()
    await vi.waitFor(() => expect(mocks.unsubscribeUser).toHaveBeenCalledWith('PFriend'))
    expect(store.isSubscribed('PFriend')).toBe(false)
  })

  it('после перезапуска очередь ждёт блока первой транзакции, если та ещё в пути', async () => {
    mocks.subscribeUser.mockResolvedValueOnce('txSub')
    const first = useUserRelationsStore()
    await first.subscribe('PFriend')
    await first.unsubscribe('PFriend')
    first.reset()

    setActivePinia(createPinia())
    mocks.pendingItems = [{ txid: 'txSub', kind: 'subscribe', address: 'PFriend' }]
    mocks.unsubscribeUser.mockResolvedValueOnce('txUnsub')
    node({ subscribes: [] })
    const store = useUserRelationsStore()
    await store.init()
    expect(store.isSubscribed('PFriend')).toBe(false)
    expect(mocks.unsubscribeUser).not.toHaveBeenCalled()

    confirmed('txSub')
    await vi.waitFor(() => expect(mocks.unsubscribeUser).toHaveBeenCalledWith('PFriend'))
  })

  it('после перезапуска подписка ещё в пути — повторная не уходит (нода ответила бы «уже подписан»)', async () => {
    mocks.pendingItems = [{ txid: 'txOld', kind: 'subscribe', address: 'PFriend' }]
    node({ subscribes: [] })
    const store = useUserRelationsStore()
    await store.init()

    await expect(store.setSubscription('PFriend', 'public')).resolves.toBe('queued')
    expect(store.isSubscribed('PFriend')).toBe(true)
    confirmed('txOld')
    await Promise.resolve()
    expect(mocks.subscribeUser).not.toHaveBeenCalled()
  })

  it('заблокировал и сразу разблокировал — разблокировка после блока, чат возвращается', async () => {
    mocks.blockUser.mockResolvedValueOnce('txBlock')
    mocks.unblockUser.mockResolvedValueOnce('txUnblock')
    const store = useUserRelationsStore()
    await store.block('PBad')
    await store.unblock('PBad')
    expect(store.isBlocked('PBad')).toBe(false)
    expect(mocks.unblockUser).not.toHaveBeenCalled()

    confirmed('txBlock')
    await vi.waitFor(() => expect(mocks.unblockUser).toHaveBeenCalledWith('PBad'))
    await vi.waitFor(() => expect(mocks.setIgnoredByAddress).toHaveBeenCalledWith('PBad', false))
  })
})

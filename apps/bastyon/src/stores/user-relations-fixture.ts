import { afterEach, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  auth: { getUserAddress: 'PMe' as string | null },
  rpcCall: vi.fn(),
  blockUser: vi.fn(),
  unblockUser: vi.fn(),
  subscribeUser: vi.fn(),
  subscribeUserPrivate: vi.fn(),
  unsubscribeUser: vi.fn(),
  matrixClient: {} as unknown,
  setIgnoredByAddress: vi.fn(),
  pendingItems: [] as Array<{ txid: string; kind: string; address?: string }>,
  toastError: vi.fn(),
}))
vi.mock('@/stores', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('@/helpers/api/request', () => ({ rpcCall: mocks.rpcCall }))
vi.mock('@/blockchain/core/actions/user-relations-action', () => ({
  blockUser: mocks.blockUser,
  unblockUser: mocks.unblockUser,
  subscribeUser: mocks.subscribeUser,
  subscribeUserPrivate: mocks.subscribeUserPrivate,
  unsubscribeUser: mocks.unsubscribeUser,
}))
vi.mock('@/stores/pending-transactions-store', () => ({
  usePendingTransactionsStore: () => ({ items: mocks.pendingItems }),
}))
vi.mock('@/services/toast/app-toast', () => ({ appToast: { error: mocks.toastError } }))
vi.mock('@/features/messenger/services/matrix-service', () => ({
  matrixService: {
    getClient: () => mocks.matrixClient,
    setIgnoredByAddress: mocks.setIgnoredByAddress,
  },
}))

import { notifyTransactionSettled } from '@/blockchain/core/transactions/broadcast-events'
import { useUserRelationsStore } from './user-relations-store'

/** Транзакция попала в блок. */
const confirmed = (txid: string): void => notifyTransactionSettled(txid, true)

/** Ответы ноды: профили по адресу и подписки текущего пользователя. */
function node(opts: {
  profiles?: Record<string, { blocking?: unknown[] }>
  subscribes?: Array<Record<string, unknown>>
}) {
  mocks.rpcCall.mockImplementation(async (req: { method: string; parameters: unknown[] }) => {
    if (req.method === 'getusersubscribes') return opts.subscribes ?? []
    if (req.method === 'getuserblockings') {
      return opts.profiles?.[req.parameters[0] as string]?.blocking ?? []
    }
    const addresses = (req.parameters[0] as string[]) ?? []
    return addresses.map((address) => ({ address, ...(opts.profiles?.[address] ?? {}) }))
  })
}

beforeEach(() => {
  setActivePinia(createPinia())
  mocks.auth.getUserAddress = 'PMe'
  mocks.matrixClient = {}
  mocks.pendingItems = []
  mocks.toastError.mockReset()
  localStorage.clear()
  for (const fn of [
    mocks.rpcCall,
    mocks.blockUser,
    mocks.unblockUser,
    mocks.subscribeUser,
    mocks.subscribeUserPrivate,
    mocks.unsubscribeUser,
    mocks.setIgnoredByAddress,
  ])
    fn.mockReset()
  for (const fn of [
    mocks.blockUser,
    mocks.unblockUser,
    mocks.subscribeUser,
    mocks.subscribeUserPrivate,
    mocks.unsubscribeUser,
  ])
    fn.mockResolvedValue('tx')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  useUserRelationsStore().reset()
  vi.restoreAllMocks()
})

export { mocks, confirmed, node }

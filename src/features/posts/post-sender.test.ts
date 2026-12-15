import { describe, it, expect, vi, beforeEach } from 'vitest'

import {
  exportPost,
  serializePost,
  type SharePostData,
} from '@/blockchain/core/actions/post-action'
import { DEFAULT_TX_FEE } from '@/blockchain/constants/transactions'

// --- Моки IO-границ (pure serialize/export/validate — реальные) ---
const mocks = vi.hoisted(() => ({
  keyPair: { ecPair: {} } as unknown,
  address: 'PSenderAddr' as unknown,
  buildTransaction: vi.fn(),
  feeUnspents: vi.fn(),
  filterAvailableUnspents: vi.fn(),
  selectBestUnspents: vi.fn(),
  lockUTXOs: vi.fn(),
  broadcastTransaction: vi.fn(),
}))

vi.mock('@/blockchain', () => ({
  useAuthStore: () => ({ getKeyPair: mocks.keyPair, getUserAddress: mocks.address }),
}))
vi.mock('@/blockchain/core/transactions/transaction-builder', () => ({
  buildTransaction: mocks.buildTransaction,
}))
vi.mock('@/blockchain/core/transactions/unspents-manager', () => ({
  feeUnspents: mocks.feeUnspents,
  filterAvailableUnspents: mocks.filterAvailableUnspents,
  selectBestUnspents: mocks.selectBestUnspents,
  lockUTXOs: mocks.lockUTXOs,
}))
vi.mock('@/blockchain/core/transactions/transaction-sender', () => ({
  broadcastTransaction: mocks.broadcastTransaction,
}))
vi.mock('@/i18n', () => ({ t: (key: string) => key }))

import { sendPost } from './post-sender'

const utxos = [{ txid: 'u1', vout: 0, amount: 1, scriptPubKey: '00' }]
const validPost: SharePostData = { message: 'Hello world', tags: ['news'], language: 'en' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.keyPair = { ecPair: {} }
  mocks.address = 'PSenderAddr'
  mocks.feeUnspents.mockResolvedValue(utxos)
  mocks.filterAvailableUnspents.mockReturnValue(utxos)
  mocks.selectBestUnspents.mockReturnValue(utxos)
  mocks.buildTransaction.mockResolvedValue({
    hex: 'deadbeef',
    totalInputAmount: 1,
    totalOutputAmount: 1,
    usedUnspents: utxos,
    outputs: [],
  })
  mocks.broadcastTransaction.mockResolvedValue('txid-happy')
})

describe('sendPost', () => {
  it('бросает ошибку авторизации без keyPair', async () => {
    mocks.keyPair = null
    await expect(sendPost(validPost)).rejects.toThrow('postMsg.errAuthRequired')
  })

  it('бросает ошибку авторизации без адреса', async () => {
    mocks.address = null
    await expect(sendPost(validPost)).rejects.toThrow('postMsg.errAuthRequired')
  })

  it('бросает ошибку валидации (пустой пост)', async () => {
    await expect(sendPost({ language: 'en', tags: ['t'] })).rejects.toThrow(
      'postMsg.validation.empty'
    )
    expect(mocks.buildTransaction).not.toHaveBeenCalled()
  })

  it('нет доступных unspents → errNoUnspents', async () => {
    mocks.filterAvailableUnspents.mockReturnValue([])
    await expect(sendPost(validPost)).rejects.toThrow('postMsg.errNoUnspents')
  })

  it('монеты запрошены заранее; в запомненных пусто — спрашивает ноду заново', async () => {
    await sendPost(validPost)
    expect(mocks.feeUnspents).toHaveBeenCalledTimes(1)
    expect(mocks.feeUnspents).toHaveBeenCalledWith('PSenderAddr')

    vi.clearAllMocks()
    const fresh = [{ txid: 'u2', vout: 1, amount: 1, scriptPubKey: '00' }]
    mocks.feeUnspents.mockResolvedValueOnce([]).mockResolvedValueOnce(fresh)
    mocks.filterAvailableUnspents.mockImplementation((list: unknown[]) => list)
    mocks.selectBestUnspents.mockImplementation((list: unknown[]) => list)
    await sendPost(validPost)
    expect(mocks.feeUnspents).toHaveBeenLastCalledWith('PSenderAddr', { fresh: true })
    expect(mocks.lockUTXOs).toHaveBeenCalledWith(fresh)
  })

  it('не удалось подобрать unspents → errSelectUnspents', async () => {
    mocks.selectBestUnspents.mockReturnValue([])
    await expect(sendPost(validPost)).rejects.toThrow('postMsg.errSelectUnspents')
  })

  it('happy path: собирает транзакцию с корректными serialize/operationType/fee', async () => {
    const txid = await sendPost(validPost)
    expect(txid).toBe('txid-happy')

    expect(mocks.lockUTXOs).toHaveBeenCalledWith(utxos)
    expect(mocks.buildTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        fromAddress: 'PSenderAddr',
        serializedData: serializePost(validPost),
        operationType: 'share',
        fee: DEFAULT_TX_FEE,
      })
    )
  })

  it('happy path: бродкастит через общий отправитель с защитами V1', async () => {
    await expect(sendPost(validPost)).resolves.toBe('txid-happy')
    expect(mocks.broadcastTransaction).toHaveBeenCalledWith({
      hex: 'deadbeef',
      messageData: exportPost(validPost),
      operationType: 'share',
      // Блок ждёт общий трекер; в часах пост показывает свой стор.
      pending: { kind: 'post', title: 'Hello world' },
    })
  })

  it('отложенная публикация (settings.t > 1) → передаёт delayedNtime', async () => {
    await sendPost({ ...validPost, settings: { t: 1_900_000_000 } })
    expect(mocks.buildTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ delayedNtime: 1_900_000_000 })
    )
    // Трекер не ждёт блока раньше запланированного времени.
    expect(mocks.broadcastTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        pending: expect.objectContaining({ kind: 'post', notBefore: 1_900_000_000_000 }),
      })
    )
  })

  it('без отложенной публикации delayedNtime не передаётся', async () => {
    await sendPost(validPost)
    const callArg = mocks.buildTransaction.mock.calls[0]![0]
    expect(callArg).not.toHaveProperty('delayedNtime')
  })
})

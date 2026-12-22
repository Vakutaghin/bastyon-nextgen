import { describe, expect, it, vi, beforeEach } from 'vitest'
import {
  executePayment,
  paymentQuote,
  PaymentCancelled,
  type Payment,
  type PaymentReview,
} from './payment-review'
import { NodeRejectError } from './node-reject'
import { BroadcastStatusUnknownError } from './transaction-sender'
import { filterAvailableUnspents, lockUTXOs, unlockUTXOs } from './unspents-manager'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/helpers/api/request', () => ({
  rpcCall: rpc,
  rpcCallWithAuth: vi.fn(),
  getByPRC: vi.fn(),
}))
vi.mock('@/i18n', () => ({ t: (k: string) => k }))

const payment: Payment = {
  sender: 'sender',
  target: 'target',
  kind: 'transfer',
  value: 99999000,
  fee: 1000,
}
const coins = [{ amount: 1, txid: 'b'.repeat(64), vout: 1, scriptPubKey: 'beef' }]
const build = vi.fn(async () => ({ hex: '0102', feePaidSatoshis: 1000 }))
const send = vi.fn(async () => 'f'.repeat(64))
const accept: PaymentReview = { current: () => true, confirm: async () => true }
function run(review: PaymentReview = accept) {
  lockUTXOs(coins)
  return executePayment(payment, coins, review, build, send)
}
beforeEach(() => {
  vi.clearAllMocks()
  unlockUTXOs(coins)
  rpc.mockResolvedValue(coins)
})

describe('payment review', () => {
  it('включает мелкую сдачу в списание и комиссию до подписания', () => {
    expect(paymentQuote({ ...payment, value: 99998999 }, coins)).toMatchObject({
      fee: 1001,
      total: 100000000,
    })
    expect(paymentQuote({ ...payment, value: 99998300 }, coins)).toMatchObject({
      fee: 1000,
      total: 99999300,
    })
  })
  it('во время просмотра монеты свободны, при отмене нет ни подписи, ни отправки', async () => {
    await expect(
      run({
        ...accept,
        confirm: async () => {
          expect(filterAvailableUnspents(coins)).toEqual(coins)
          return false
        },
      })
    ).rejects.toBeInstanceOf(PaymentCancelled)
    expect(build).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })
  it('при изменении входа или захвате другим платежом не освобождает чужой лок', async () => {
    rpc.mockResolvedValueOnce([{ ...coins[0], amount: 2 }])
    await expect(run()).rejects.toThrow('wallet.inputsChanged')
    await expect(
      run({
        ...accept,
        confirm: async () => {
          lockUTXOs(coins)
          return true
        },
      })
    ).rejects.toThrow('wallet.inputsChanged')
    expect(filterAvailableUnspents(coins)).toEqual([])
    expect(build).not.toHaveBeenCalled()
  })
  it('смена ключа в процессе сборки и изменение комиссии отменяют отправку', async () => {
    await expect(run({ current: () => false })).rejects.toBeInstanceOf(PaymentCancelled)
    expect(build).not.toHaveBeenCalled()
    expect(filterAvailableUnspents(coins)).toEqual(coins)
    let current = true
    build.mockImplementationOnce(async () => {
      current = false
      return { hex: '0102', feePaidSatoshis: 1000 }
    })
    await expect(run({ ...accept, current: () => current })).rejects.toBeInstanceOf(
      PaymentCancelled
    )
    expect(filterAvailableUnspents(coins)).toEqual(coins)
    build.mockResolvedValueOnce({ hex: '0102', feePaidSatoshis: 1001 })
    await expect(run()).rejects.toThrow('wallet.inputsChanged')
    expect(send).not.toHaveBeenCalled()
  })
  it('повтор из другого окна не доходит до подписи', async () => {
    let finish!: (value: boolean) => void
    const first = run({
      ...accept,
      confirm: () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    })
    await expect(run()).rejects.toThrow('wallet.sending')
    finish(true)
    await first
    expect(build).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledTimes(1)
  })
  it('явный отказ и ошибка сборки освобождают входы для новой попытки', async () => {
    build.mockRejectedValueOnce(new Error('build'))
    await expect(run()).rejects.toThrow('build')
    expect(filterAvailableUnspents(coins)).toEqual(coins)
    send.mockRejectedValueOnce(new NodeRejectError(-26, 'denied'))
    await expect(run()).rejects.toThrow('denied')
    expect(filterAvailableUnspents(coins)).toEqual(coins)
  })
  it('потеря ответа сохраняет лок и TXID до явного подтверждения повтора', async () => {
    const txid = 'a'.repeat(64)
    send.mockRejectedValueOnce(new BroadcastStatusUnknownError(txid, new Error('timeout')))
    await expect(run()).rejects.toBeInstanceOf(BroadcastStatusUnknownError)
    expect(filterAvailableUnspents(coins)).toEqual([])
    expect(send).toHaveBeenCalledTimes(1)
    unlockUTXOs(coins)
    await run({
      ...accept,
      confirm: async (quote) => {
        expect(quote.previous?.txid).toBe(txid)
        return true
      },
    })
    expect(send).toHaveBeenCalledTimes(2)
  })
})

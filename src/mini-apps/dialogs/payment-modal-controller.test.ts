import { describe, it, expect, beforeEach } from 'vitest'
import {
  openPaymentModal,
  resolvePaymentModal,
  isPaymentModalOpen,
  currentPaymentPayload,
  currentPaymentAppName,
  currentPaymentDetails,
  paymentModalBusy,
  _resetPaymentModalForTests,
} from './payment-modal-controller'

beforeEach(() => {
  _resetPaymentModalForTests()
})

describe('payment-modal-controller', () => {
  it('rejects malformed payload synchronously without opening modal', async () => {
    const result = await openPaymentModal({ recievers: 'not-an-array' })
    expect(result.rejected).toBe(true)
    expect(result.reason).toMatch(/^payment_invalid_payload:/)
    expect(isPaymentModalOpen.value).toBe(false)
  })

  it('rejects missing fields', async () => {
    const result = await openPaymentModal({ recievers: [{ address: 'Pxxx' }] })
    expect(result.rejected).toBe(true)
  })

  it('запрос приложения отменён (приложение закрыли) — окно оплаты закрывается', async () => {
    const ctrl = new AbortController()
    const p = openPaymentModal(
      { recievers: [{ address: 'PQ8AiCHJaTZAThr2TnpkQYDyVd1Hidq4PM', amount: 0.5 }] },
      'Barteron',
      ctrl.signal
    )
    expect(isPaymentModalOpen.value).toBe(true)
    ctrl.abort()
    expect(await p).toEqual({ rejected: true, reason: 'aborted' })
    expect(isPaymentModalOpen.value).toBe(false)
  })

  it('opens modal for a valid payload and exposes payment', async () => {
    const p = openPaymentModal({
      recievers: [{ address: 'PQ8AiCHJaTZAThr2TnpkQYDyVd1Hidq4PM', amount: 0.5 }],
    })
    expect(isPaymentModalOpen.value).toBe(true)
    expect(currentPaymentPayload.value?.recievers).toHaveLength(1)

    resolvePaymentModal({ rejected: true, reason: 'user_cancelled' })
    const result = await p
    expect(result.rejected).toBe(true)
    expect(isPaymentModalOpen.value).toBe(false)
  })

  it('parallel calls are gated — second is rejected with payment_modal_busy', async () => {
    const p1 = openPaymentModal({
      recievers: [{ address: 'PQ8AiCHJaTZAThr2TnpkQYDyVd1Hidq4PM', amount: 1 }],
    })
    const p2 = openPaymentModal({
      recievers: [{ address: 'PQ8AiCHJaTZAThr2TnpkQYDyVd1Hidq4PM', amount: 2 }],
    })
    const r2 = await p2
    expect(r2.rejected).toBe(true)
    expect(r2.reason).toBe('payment_modal_busy')

    // p1 продолжает ждать резолва
    resolvePaymentModal({ transaction: 'txid_abc', completed: true })
    const r1 = await p1
    expect(r1.transaction).toBe('txid_abc')
  })

  it('clamps feemode to include|exclude only', async () => {
    const r = await openPaymentModal({
      recievers: [{ address: 'PQ', amount: 1 }],
      feemode: 'weird',
    })
    expect(r.rejected).toBe(true)
  })

  // ─── N22: payload проверяется по-настоящему ───────────────────────────────

  it('отклоняет получателя с невалидным адресом', async () => {
    const r = await openPaymentModal({
      recievers: [{ address: 'not-a-pocketnet-address', amount: 1 }],
    })
    expect(r.rejected).toBe(true)
    expect(r.reason).toMatch(/invalid_address/)
    expect(isPaymentModalOpen.value).toBe(false)
  })

  it('отклоняет сумму ниже порога пыли', async () => {
    const r = await openPaymentModal({
      recievers: [{ address: 'PQ8AiCHJaTZAThr2TnpkQYDyVd1Hidq4PM', amount: 1e-9 }],
    })
    expect(r.rejected).toBe(true)
    expect(r.reason).toMatch(/amount_below_dust/)
  })

  it('платёж по ссылке магазина: сведения для окна живут, пока оно открыто', async () => {
    const details = { store: { name: 'Лавка' }, askEmail: true, expiresAt: 1_900_000_000_000 }
    const p = openPaymentModal(
      { recievers: [{ address: 'PQ8AiCHJaTZAThr2TnpkQYDyVd1Hidq4PM', amount: 1 }] },
      'Demo app',
      undefined,
      details
    )
    expect(currentPaymentDetails.value).toEqual(details)
    expect(paymentModalBusy()).toBe(true)
    resolvePaymentModal({ transaction: 'tx', completed: true, contacts: { email: 'a@b.c' } })
    expect((await p).contacts).toEqual({ email: 'a@b.c' })
    expect(currentPaymentDetails.value).toBeNull()
    expect(paymentModalBusy()).toBe(false)
  })

  it('запоминает имя приложения для строки «Запросило»', async () => {
    const p = openPaymentModal(
      { recievers: [{ address: 'PQ8AiCHJaTZAThr2TnpkQYDyVd1Hidq4PM', amount: 1 }] },
      'Demo app'
    )
    expect(currentPaymentAppName.value).toBe('Demo app')

    resolvePaymentModal({ rejected: true, reason: 'user_cancelled' })
    await p
    expect(currentPaymentAppName.value).toBe('')
  })
})

it('не открывает счет, если запрос уже отменен', async () => {
  const ctrl = new AbortController()
  ctrl.abort()
  const result = await openPaymentModal(
    { recievers: [{ address: 'PQ8AiCHJaTZAThr2TnpkQYDyVd1Hidq4PM', amount: 1 }] },
    'Demo',
    ctrl.signal
  )
  expect(result).toEqual({ rejected: true, reason: 'aborted' })
  expect(isPaymentModalOpen.value).toBe(false)
})

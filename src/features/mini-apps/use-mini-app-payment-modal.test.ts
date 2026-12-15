import { mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UserError } from '@/helpers/common/user-error'
import {
  openPaymentModal,
  isPaymentModalOpen,
  resolvePaymentModal,
} from '@/mini-apps/dialogs/payment-modal-controller'
import { useMiniAppPaymentModal } from './use-mini-app-payment-modal'

const mocks = vi.hoisted(() => ({
  build: vi.fn(),
  send: vi.fn(),
  unlock: vi.fn(),
  unspents: vi.fn(),
  auth: { getUserAddress: 'owner', getKeyPair: {}, accountEpoch: 0 },
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: ref('ru') }) }))
vi.mock('@/i18n', () => ({ bcp47: () => 'ru-RU' }))
vi.mock('@/blockchain', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('@/blockchain/core/transactions/unspents-manager', () => ({
  getUnspents: mocks.unspents,
  filterAvailableUnspents: (list: unknown) => list,
  selectAndLockUnspents: () => ['input'],
  unlockUTXOs: mocks.unlock,
}))
vi.mock('@/blockchain/core/transactions/transaction-builder', () => ({
  buildTransferTransaction: mocks.build,
}))
vi.mock('@/blockchain/core/transactions/transaction-sender', () => ({
  sendTransactionWithMessage: mocks.send,
}))
vi.mock('@/services/app-sounds', () => ({ playSound: vi.fn() }))

describe('Подтверждение счета', () => {
  const request = { recievers: [{ address: 'PQ8AiCHJaTZAThr2TnpkQYDyVd1Hidq4PM', amount: 2 }] }
  function mountModal() {
    let modal!: ReturnType<typeof useMiniAppPaymentModal>
    const wrapper = mount(
      defineComponent(() => {
        modal = useMiniAppPaymentModal()
        return () => null
      })
    )
    return { modal, wrapper }
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.unspents.mockResolvedValue([])
  })

  it('при замене счета до отправки снимает блокировку входов и не оплачивает новый счет', async () => {
    const ctrl = new AbortController()
    const first = openPaymentModal(request, 'Test', ctrl.signal)
    const { modal, wrapper } = mountModal()
    try {
      mocks.build.mockImplementationOnce(async () => {
        ctrl.abort()
        void openPaymentModal(request, 'Second')
        return { hex: 'unused' }
      })
      await modal.onConfirm()
      expect(await first).toEqual({ rejected: true, reason: 'aborted' })
      expect(mocks.unlock).toHaveBeenCalledWith(['input'])
      expect(mocks.send).not.toHaveBeenCalled()
      expect(isPaymentModalOpen.value).toBe(true)
    } finally {
      resolvePaymentModal({ rejected: true })
      wrapper.unmount()
    }
  })

  it('освобождает входы после ошибки сборки и сохраняет блокировку при потере ответа ноды', async () => {
    void openPaymentModal(request, 'Test')
    const { modal, wrapper } = mountModal()
    try {
      mocks.build.mockRejectedValueOnce(new UserError('Сборка прервана'))
      await modal.onConfirm()
      expect(mocks.unlock).toHaveBeenCalledWith(['input'])
      expect(mocks.send).not.toHaveBeenCalled()
      expect(modal.error.value).toBe('Сборка прервана')

      mocks.build.mockResolvedValueOnce({ hex: 'unused' })
      mocks.send.mockRejectedValueOnce(new UserError('Нет ответа'))
      await modal.onConfirm()
      expect(mocks.send).toHaveBeenCalledTimes(1)
      expect(mocks.unlock).toHaveBeenCalledTimes(1)
      expect(modal.error.value).toBe('Нет ответа')
    } finally {
      resolvePaymentModal({ rejected: true })
      wrapper.unmount()
    }
  })
})

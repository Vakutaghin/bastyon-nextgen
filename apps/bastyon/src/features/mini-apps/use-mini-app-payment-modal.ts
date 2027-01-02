import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { UserError, userErrorText } from '@/helpers/common/user-error'
import { bcp47 } from '@/i18n'
import { useAuthStore } from '@/blockchain'
import {
  getUnspents,
  filterAvailableUnspents,
  selectAndLockUnspents,
  unlockUTXOs,
} from '@/blockchain/core/transactions/unspents-manager'
import { buildTransferTransaction } from '@/blockchain/core/transactions/transaction-builder'
import { splitFeeAcrossReceivers } from '@/blockchain/core/transactions/split-fee'
import { sendTransactionWithMessage } from '@/blockchain/core/transactions/transaction-sender'
import { transferFee } from '@nextgen/pocketnet/wallet/transfer-fee'
import { utf8Length } from '@/helpers/common/op-return'
import { fitOpReturnText } from '@/helpers/common/op-return'
import { playSound } from '@/services/app-sounds'
import {
  isPaymentModalOpen,
  currentPaymentPayload,
  currentPaymentAppName,
  currentPaymentDetails,
  resolvePaymentModal,
} from '@/mini-apps/dialogs/payment-modal-controller'

export function useMiniAppPaymentModal() {
  const { t, locale } = useI18n()
  const authStore = useAuthStore()

  const isOpen = computed(() => isPaymentModalOpen.value)
  // Имя приходит из контроллера вместе с payload — prop никто не передавал (N22).
  const appName = computed(() => currentPaymentAppName.value)
  const payment = computed(() => currentPaymentPayload.value)
  /**
   * Сообщение платежа пишется в OP_RETURN, а нода пропускает там 80 байт.
   * Приложение вправе прислать до 256 символов — показываем и отправляем то,
   * что поместится: иначе платёж отвергла бы нода.
   */
  const message = computed(() => fitOpReturnText(payment.value?.message ?? ''))
  const total = computed(() => (payment.value?.recievers ?? []).reduce((s, r) => s + r.amount, 0))
  const feemodeLabel = computed(() =>
    payment.value?.feemode === 'exclude'
      ? t('miniapps.feemodeSenderPays')
      : t('miniapps.feemodeReceiverPays')
  )
  const sending = ref(false)
  const error = ref<string | null>(null)

  // ── Платёж по ссылке магазина ───────────────────────────────────────────
  const details = computed(() => currentPaymentDetails.value)
  const email = ref('')
  const phone = ref('')
  const now = ref(Date.now())
  let clock: ReturnType<typeof setInterval> | null = null
  const stopClock = (): void => {
    if (clock) clearInterval(clock)
    clock = null
  }
  // Срок ссылки проверяем каждую секунду, пока окно открыто.
  watch(
    details,
    (d) => {
      stopClock()
      email.value = ''
      phone.value = ''
      now.value = Date.now()
      if (d?.expiresAt) clock = setInterval(() => (now.value = Date.now()), 1000)
    },
    { immediate: true }
  )
  onBeforeUnmount(stopClock)

  const expired = computed(() => !!details.value?.expiresAt && now.value >= details.value.expiresAt)
  const expiresText = computed(() =>
    details.value?.expiresAt
      ? new Intl.DateTimeFormat(bcp47(locale.value), {
          dateStyle: 'short',
          timeStyle: 'short',
        }).format(details.value.expiresAt)
      : ''
  )
  const emailOk = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()))
  const phoneOk = computed(() => phone.value.replace(/\D/g, '').length >= 5)
  /** Платить нельзя: ссылка истекла или магазин ждёт контакт, а его нет. */
  const blocked = computed(() => {
    const d = details.value
    if (!d) return false
    return expired.value || (!!d.askEmail && !emailOk.value) || (!!d.askPhone && !phoneOk.value)
  })

  /**
   * Комиссия, которую показываем до оплаты: по одному входу — столько платит
   * обычная покупка. Точную считаем перед сборкой, когда известны входы.
   * Один сатоши тут держать нельзя: сеть такой перевод отклоняет (-26).
   */
  const estimatedFee = computed(() =>
    transferFee({
      inputs: 1,
      outputs: payment.value?.recievers.length ?? 1,
      messageBytes: utf8Length(message.value),
    })
  )

  function formatAmount(n: number): string {
    return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 8 })
  }

  // Подтверждение относится только к тому счету и владельцу, которые были на экране.
  watch(payment, () => {
    error.value = null
  })
  watch(
    () => authStore.accountEpoch,
    () => {
      if (payment.value) resolvePaymentModal({ rejected: true, reason: 'aborted' })
    },
    { flush: 'sync' }
  )

  async function onConfirm() {
    if (!payment.value || sending.value || blocked.value) return
    const request = payment.value
    const epoch = authStore.accountEpoch
    const mainAddr = authStore.getUserAddress
    const keyPair = authStore.getKeyPair
    if (!mainAddr || !keyPair) {
      error.value = t('miniapps.errorAuthRequired')
      return
    }

    const active = () =>
      payment.value === request &&
      authStore.accountEpoch === epoch &&
      authStore.getUserAddress === mainAddr
    const canSend = () =>
      active() && (!details.value?.expiresAt || Date.now() < details.value.expiresAt)
    if (!canSend()) return
    const feemode = request.feemode ?? 'include'
    const totalAmount = total.value
    const requiredAmount = feemode === 'exclude' ? totalAmount + estimatedFee.value : totalAmount

    let unsentInputs: ReturnType<typeof selectAndLockUnspents> | undefined
    sending.value = true
    error.value = null
    try {
      const all = await getUnspents(mainAddr, 1, 9_999_999)
      if (!canSend()) return
      const available = filterAvailableUnspents(all, false)
      // Лок входов, как в контентных отправителях (P2-5): вторая оплата подряд не
      // подберёт те же UTXO, пока нода не увидела первую транзакцию.
      const selected = selectAndLockUnspents(available, requiredAmount)
      if (!selected.length) {
        throw new UserError(t('miniapps.errorInsufficientFunds'))
      }

      unsentInputs = selected
      // Комиссия считается от размера, а размер зависит от числа входов —
      // поэтому окончательную берём уже по выбранным входам.
      const fee = transferFee({
        inputs: selected.length,
        outputs: request.recievers.length,
        messageBytes: utf8Length(message.value),
      })

      const built = await buildTransferTransaction({
        unspents: selected,
        fromAddress: mainAddr,
        sourceAddresses: [mainAddr],
        keyPair,
        outputs: splitFeeAcrossReceivers(request.recievers, feemode, fee),
        fee,
        message: message.value,
        feemode,
      })

      if (!canSend()) return
      // После начала отправки ответ может потеряться. До подтверждения ноды сохраняем лок.
      unsentInputs = undefined
      const txid = await sendTransactionWithMessage({
        hex: built.hex,
        messageData: built.messageData,
        operationType: 'transaction',
        pending: {
          sender: mainAddr,
          kind: 'payment',
          amount: totalAmount,
          ...(appName.value ? { title: appName.value } : {}),
        },
      })
      if (!active()) return
      playSound('coin')
      const d = details.value
      const contacts =
        d?.askEmail || d?.askPhone
          ? {
              ...(d.askEmail ? { email: email.value.trim() } : {}),
              ...(d.askPhone ? { phone: phone.value.trim() } : {}),
            }
          : undefined
      resolvePaymentModal({ transaction: txid, completed: true, ...(contacts ? { contacts } : {}) })
    } catch (e) {
      if (active()) error.value = userErrorText(e, t('miniapps.errorPaymentFailed'))
    } finally {
      if (unsentInputs) unlockUTXOs(unsentInputs)
      sending.value = false
    }
  }

  function onCancel() {
    if (sending.value) return
    resolvePaymentModal({ rejected: true, reason: 'user_cancelled' })
  }
  return {
    t,
    isOpen,
    appName,
    payment,
    message,
    total,
    feemodeLabel,
    sending,
    error,
    details,
    email,
    phone,
    expired,
    expiresText,
    blocked,
    estimatedFee,
    formatAmount,
    onConfirm,
    onCancel,
  }
}

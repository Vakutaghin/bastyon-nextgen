import { onScopeDispose, ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { userErrorText } from '@/helpers/common/user-error'
import { appToast } from '@/services/toast/app-toast'
import { useDonateStore } from '@/stores'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { DUST_VALUE, toSatoshis } from '@/blockchain/constants/transactions'
import { DONATE_MARKER } from '@/helpers/common/op-return'
import { transferFee } from '@/blockchain/core/transactions/transfer-fee'
import { useSpendableBalance } from '@/features/money/use-spendable-balance'
import { usePaymentReview } from '@/features/money/use-payment-review'
import { PaymentCancelled } from '@/blockchain/core/transactions/payment-review'
import { BroadcastStatusUnknownError } from '@/blockchain/core/transactions/transaction-sender'
import { userName } from '@/services/user-names'
import { copyText } from '@/helpers/common/clipboard'
import { useQuery } from '@tanstack/vue-query'
import { rpcCall } from '@/helpers/api/request'
import { rpcEndpoints } from '@/helpers/api/rpc-endpoints'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import { parseDonationAddresses, type DonationAddress } from '@/helpers/profile/donation-addresses'
/** Пресеты быстрых сумм доната (PKOIN). */
export const PRESETS = [1, 5, 10, 50]

export function useDonation(onSent?: () => void, requireReview = false) {
  const { t } = useI18n()
  const donateStore = useDonateStore()
  let generation = 0
  const authStore = useAuthStore()

  const amount = ref('')
  const sending = ref(false)
  const payment = usePaymentReview()
  const paymentError = ref('')
  const {
    balance,
    formattedBalance,
    failed: balanceFailed,
    reload: reloadBalance,
  } = useSpendableBalance(() => donateStore.isOpen)

  const recipientLabel = computed<string>(() => userName(donateStore.address, donateStore.name))

  // Адреса для пожертвований из профиля получателя (поле `b`), как в окне доната
  // старого клиента: перевести можно и не в PKOIN. Короткий профиль: полный у
  // популярного автора несёт список всех подписчиков.
  const { data: recipientWallets } = useQuery({
    queryKey: computed(() => ['donation-addresses', donateStore.address]),
    queryFn: async (): Promise<DonationAddress[]> => {
      const address = donateStore.address
      const profiles = await rpcCall<UserProfile[]>({
        method: rpcEndpoints.getUserProfile,
        parameters: [[address], '1'],
        options: { auth: false },
      })
      return parseDonationAddresses(profiles.find((p) => p?.address === address)?.b)
    },
    enabled: computed(() => donateStore.isOpen && !!donateStore.address),
    staleTime: 5 * 60 * 1000,
  })
  const otherWallets = computed<DonationAddress[]>(() => recipientWallets.value ?? [])

  async function copyWallet(address: string): Promise<void> {
    if (await copyText(address)) appToast.success({ message: t('donate.addressCopied') })
    else appToast.error({ message: t('explorerShared.copyFailed') })
  }
  const numericAmount = computed<number>(() => Number(amount.value))

  // Донат меньше комиссии бессмыслен: получателю не достанется ничего.
  // Комиссия считается от размера, а не фиксированным сатоши — с ним сеть
  // отклоняет денежный перевод (-26).
  const minDonate = transferFee({ inputs: 1, outputs: 1, messageBytes: DONATE_MARKER.length })

  const validationError = computed<string | null>(() => {
    if (!amount.value) return null
    const n = numericAmount.value
    if (
      !/^\d*(?:\.\d{1,8})?$/.test(String(amount.value)) ||
      !Number.isSafeInteger(toSatoshis(n)) ||
      n <= 0
    )
      return t('donate.errAmount')
    if (toSatoshis(n) < toSatoshis(minDonate) + toSatoshis(DUST_VALUE))
      return t('donate.errAmountTooSmall')
    if (balance.value !== null && n > balance.value) return t('donate.errInsufficient')
    return null
  })

  const canSend = computed<boolean>(
    () =>
      !sending.value &&
      (!requireReview || !!authStore.getKeyPair) &&
      !!authStore.getUserAddress &&
      authStore.getUserAddress !== donateStore.address &&
      !!donateStore.address &&
      numericAmount.value > minDonate &&
      !validationError.value
  )

  watch(
    () => authStore.getUserAddress,
    () => {
      if (donateStore.isOpen) donateStore.close()
    },
    { flush: 'sync' }
  )
  watch(
    [() => donateStore.isOpen, () => donateStore.address],
    () => {
      generation++
      payment.resolve(false)
      paymentError.value = ''
      sending.value = false
      amount.value = ''
    },
    { flush: 'sync', immediate: true }
  )
  onScopeDispose(() => {
    generation++
  })

  function handleCancel(): void {
    if (sending.value) return
    donateStore.close()
  }

  async function onSend(): Promise<void> {
    const from = authStore.getUserAddress
    const to = donateStore.address
    const value = numericAmount.value
    const mine = generation
    if (!canSend.value || !from || !donateStore.isOpen || from === to) return
    paymentError.value = ''
    sending.value = true
    try {
      const { donateToAuthor } = await import('@/blockchain/core/actions/donate-action')
      if (mine !== generation || from !== authStore.getUserAddress) return
      await donateToAuthor(
        to,
        value,
        requireReview ? payment.review(() => mine === generation) : undefined
      )
      if (mine !== generation) return
      appToast.success({ message: t('donate.sentToast') })
      donateStore.close()
      onSent?.()
    } catch (e) {
      if (mine !== generation || e instanceof PaymentCancelled) return
      const message = userErrorText(e, t('donate.errFailed'))
      if (requireReview)
        paymentError.value =
          message + (e instanceof BroadcastStatusUnknownError && e.txid ? ' ' + e.txid : '')
      else appToast.error({ message })
    } finally {
      if (mine === generation) sending.value = false
    }
  }
  return {
    donateStore,
    quote: payment.quote,
    checked: payment.checked,
    resolve: payment.resolve,
    paymentError,
    balanceFailed,
    reloadBalance,
    sending,
    recipientLabel,
    amount,
    balance,
    formattedBalance,
    validationError,
    otherWallets,
    copyWallet,
    handleCancel,
    onSend,
    canSend,
  }
}

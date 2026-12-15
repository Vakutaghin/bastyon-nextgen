import { preventReloadWhile } from '@/features/navigation/reload-guard'
import { computed, ref, watch, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { userErrorText } from '@/helpers/common/user-error'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { DUST_VALUE, toSatoshis } from '@/blockchain/constants/transactions'
import { transferFeeSatoshis } from '@/blockchain/core/transactions/transfer-fee'
import { PaymentCancelled } from '@/blockchain/core/transactions/payment-review'
import { BroadcastStatusUnknownError } from '@/blockchain/core/transactions/transaction-sender'
import {
  sendTransfer,
  InsufficientFundsError,
  TransferTooSmallError,
  type FeeMode,
} from '@/blockchain/core/transactions/send-transfer'
import { formatPkoin } from '@/helpers/common/pkoin-formatter'
import { fitOpReturnText, utf8Length } from '@/helpers/common/op-return'
import { useReceiverSearch } from './use-receiver-search'
import { usePaymentReview } from '../use-payment-review'

export function useWalletTransfer(onSent?: () => void) {
  const { t } = useI18n()
  const auth = useAuthStore()
  const search = useReceiverSearch()
  const payment = usePaymentReview()
  const mode = ref<'receive' | 'send'>('send')
  const amount = ref('')
  const message = ref('')
  const feemode = ref<FeeMode>('include')
  const feeOptions = computed<{ value: FeeMode; label: string }[]>(() => [
    { value: 'include', label: t('wallet.feeReceiverPays') },
    { value: 'exclude', label: t('wallet.feeSenderPays') },
  ])
  const error = ref('')
  const success = ref('')
  const txid = ref('')
  const sending = ref(false)
  preventReloadWhile(
    () => sending.value || !!amount.value || !!message.value || !!search.receiverSearchQuery.value
  )
  const currentAddress = computed(() => auth.getUserAddress)
  const bytes = computed(() => utf8Length(message.value))

  watch(message, (text) => {
    const fit = fitOpReturnText(text)
    if (fit !== text) message.value = fit
  })
  const numeric = computed(() => Number(amount.value.replace(',', '.')))
  const amountError = computed(() => {
    if (!amount.value) return ''
    const sat = toSatoshis(numeric.value)
    if (!/^\d*(?:[.,]\d{1,8})?$/.test(amount.value) || !Number.isSafeInteger(sat) || sat <= 0)
      return t('donate.errAmount')
    const minFee = transferFeeSatoshis({
      inputs: 1,
      outputs: 1,
      messageBytes: utf8Length(message.value.trim()),
    })
    if (sat < toSatoshis(DUST_VALUE) + (feemode.value === 'include' ? minFee : 0))
      return t('wallet.minReceive', { amount: formatPkoin(toSatoshis(DUST_VALUE), 8) })
    return ''
  })
  const canSend = computed(
    () =>
      mode.value === 'send' &&
      !sending.value &&
      !!currentAddress.value &&
      !!auth.getKeyPair &&
      !!search.receiverAddress.value &&
      !search.receiverAddressValidationError.value &&
      !!amount.value &&
      !amountError.value
  )

  let generation = 0
  function clearResult() {
    error.value = ''
    success.value = ''
    txid.value = ''
  }
  function clearForm() {
    search.clearReceiverLink()
    amount.value = ''
    message.value = ''
  }
  watch([mode, amount, message, feemode, search.receiverSearchQuery], clearResult, {
    flush: 'sync',
  })
  watch(
    [currentAddress, () => auth.isUserAuthenticated],
    () => {
      generation++
      payment.resolve(false)
      sending.value = false
      clearForm()
      clearResult()
      feemode.value = 'include'
    },
    { flush: 'sync' }
  )
  onScopeDispose(() => {
    generation++
  })

  async function doSend() {
    const fromAddress = currentAddress.value
    const keyPair = auth.getKeyPair
    if (!canSend.value || !fromAddress || !keyPair) return
    search.onReceiverBlur()
    if (!canSend.value) return
    const mine = ++generation
    clearResult()
    sending.value = true
    try {
      const result = await sendTransfer({
        fromAddress,
        keyPair,
        toAddress: search.receiverAddress.value,
        amount: numeric.value,
        feemode: feemode.value,
        message: message.value,
        review: payment.review(() => mine === generation),
      })
      if (mine !== generation) return
      clearForm()
      txid.value = result.txid
      success.value = t('wallet.transferSentWithFee', {
        txid: result.txid.slice(0, 16),
        fee: formatPkoin(result.feePaidSatoshis, 8),
      })
      onSent?.()
    } catch (e) {
      if (mine !== generation || e instanceof PaymentCancelled) return
      if (e instanceof BroadcastStatusUnknownError) txid.value = e.txid ?? ''
      if (e instanceof InsufficientFundsError) error.value = t('wallet.errorInsufficientFunds')
      else if (e instanceof TransferTooSmallError)
        error.value = t('wallet.minReceive', { amount: formatPkoin(toSatoshis(DUST_VALUE), 8) })
      else error.value = userErrorText(e, t('wallet.errorTransferFailed'))
    } finally {
      if (mine === generation) sending.value = false
    }
  }
  return {
    ...search,
    ...payment,
    mode,
    amount,
    message,
    bytes,
    feemode,
    feeOptions,
    error,
    success,
    txid,
    sending,
    currentAddress,
    amountError,
    canSend,
    doSend,
  }
}

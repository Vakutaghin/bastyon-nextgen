import { computed, watch, ref, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { userErrorText } from '@/helpers/common/user-error'
import { useAuthStore } from '@/blockchain'
import { paidPurchaseSupported, usePaidSubscriptionsStore } from '@/stores/paid-subscriptions-store'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { userAvatar, userName } from '@/services/user-names'
import { parseTxUnspentResponse } from '../parse-tx-unspent'
import { SUBSCRIPTION_MARKER } from '@/helpers/common/op-return'
import { useEffectsStore } from '@/stores/effects-store'
import { playSound } from '@/services/app-sounds'
import { transferFeeSatoshis } from '@/blockchain/core/transactions/transfer-fee'
import {
  filterAvailableUnspents,
  getUnspents,
} from '@/blockchain/core/transactions/unspents-manager'
import type { PaidPlanId } from '@/helpers/paid-subscription/plans'
import { usePaymentReview } from '../use-payment-review'
import { PaymentCancelled } from '@/blockchain/core/transactions/payment-review'
import { BroadcastStatusUnknownError } from '@/blockchain/core/transactions/transaction-sender'

export function usePaidSubscriptionModal(reviewPayment = false) {
  /** Выгода длинного срока против помесячной оплаты, %: 1 − 5,5/6 и 1 − 10/12. */
  const SAVINGS: Partial<Record<PaidPlanId, number>> = { '6m': 8, '1y': 17 }

  const { t } = useI18n()
  const store = usePaidSubscriptionsStore()
  const relations = useUserRelationsStore()
  const authStore = useAuthStore()
  const effects = useEffectsStore()

  const author = computed(() => store.modal.author)
  const name = computed(() => userName(author.value))
  const avatar = computed(() => userAvatar(author.value))
  const price = computed(() => store.priceOf(author.value))
  const payment = usePaymentReview()
  const paymentError = ref('')
  const ready = ref(false)
  let generation = 0
  const status = computed(() => (ready.value ? store.statusFor(author.value) : null))
  const following = computed(() => relations.isSubscribed(author.value))
  const purchaseSupported = paidPurchaseSupported()

  /** Цену или платежи не узнали — показываем «повторить», а не вечную загрузку. */
  const failed = ref(false)
  const paying = ref(false)
  const selectedPlan = ref<PaidPlanId>('1m')

  const offers = computed(() => {
    const s = status.value
    return s && (s.kind === 'active' || s.kind === 'inactive') && purchaseSupported ? s.offers : []
  })
  const selectedOffer = computed(() => offers.value.find((o) => o.plan === selectedPlan.value))

  /** Галочка подтверждения: сбрасывается при смене срока — у другого срока другая сумма. */
  const confirmed = ref(false)
  watch([selectedPlan, () => selectedOffer.value?.amount, price], () => {
    confirmed.value = false
  })

  // По умолчанию — самый короткий из доступных сроков.
  watch(
    offers,
    (list) => {
      if (list.length && !list.some((o) => o.plan === selectedPlan.value)) {
        selectedPlan.value = list[0]!.plan
      }
    },
    { immediate: true }
  )

  /** Доступный баланс основного кошелька, сатоши. */
  const balance = ref<number | null>(null)
  const insufficient = computed(
    () =>
      balance.value !== null &&
      !!selectedOffer.value &&
      balance.value <
        selectedOffer.value.amount +
          transferFeeSatoshis({ inputs: 1, outputs: 1, messageBytes: SUBSCRIPTION_MARKER.length })
  )

  const balanceFailed = ref(false)
  async function loadBalance(): Promise<void> {
    const request = generation
    balance.value = null
    balanceFailed.value = false
    const address = authStore.getUserAddress
    if (!address) return
    try {
      const unspents = filterAvailableUnspents(await getUnspents(address, 1, 9999999), false)
      if (request === generation) balance.value = parseTxUnspentResponse(unspents)
    } catch (e) {
      console.warn('[PaidSubscription] balance load failed', e)
    } finally {
      if (request === generation) balanceFailed.value = balance.value === null
    }
  }

  async function reload(): Promise<void> {
    const request = generation
    ready.value = false
    failed.value = false
    await Promise.all([store.ensurePrice(author.value, true), store.ensureMyPayments(true)])
    if (request !== generation) return
    failed.value =
      store.myPaymentsError || store.priceFailed(author.value) || !store.statusFor(author.value)
    ready.value = !failed.value
  }

  function reset() {
    generation++
    payment.resolve(false)
    ready.value = false
    paying.value = false
    confirmed.value = false
    selectedPlan.value = '1m'
    paymentError.value = ''
  }
  watch(
    [() => store.modal.open, author],
    ([open]) => {
      reset()
      if (open) {
        void loadBalance()
        void reload()
      }
    },
    { immediate: true, flush: 'sync' }
  )
  onBeforeUnmount(reset)

  function close(): void {
    if (!paying.value) store.closeModal()
  }

  async function onPay(): Promise<void> {
    const offer = selectedOffer.value
    const request = generation
    const recipient = author.value
    if (!offer || paying.value || !confirmed.value || insufficient.value || !store.modal.open)
      return
    const current = () =>
      request === generation &&
      store.modal.open &&
      author.value === recipient &&
      confirmed.value &&
      selectedOffer.value?.plan === offer.plan &&
      selectedOffer.value.amount === offer.amount &&
      selectedOffer.value.cost === offer.cost
    paying.value = true
    paymentError.value = ''
    try {
      const { subscribeFailed } = await store.pay(
        recipient,
        offer,
        reviewPayment ? payment.review(current) : undefined
      )
      if (request !== generation) return
      if (subscribeFailed)
        appToast.warning({ message: t('paidSubscriptions.modal.subscribeFailed') })
      else appToast.success({ message: t('paidSubscriptions.modal.sent') })
      playSound('coin')
      store.closeModal()
      if (typeof window !== 'undefined')
        effects.triggerCoins(window.innerWidth / 2, window.innerHeight / 3)
    } catch (e) {
      if (request !== generation || e instanceof PaymentCancelled) return
      const text = userErrorText(e, t('paidSubscriptions.errFailed'))
      if (reviewPayment)
        paymentError.value =
          text + (e instanceof BroadcastStatusUnknownError && e.txid ? ' ' + e.txid : '')
      else appToast.error({ message: text })
    } finally {
      if (request === generation) paying.value = false
    }
  }

  return {
    t,
    store,
    name,
    avatar,
    price,
    status,
    following,
    purchaseSupported,
    failed,
    paying,
    selectedPlan,
    selectedOffer,
    confirmed,
    balance,
    insufficient,
    reload,
    close,
    onPay,
    SAVINGS,
    quote: payment.quote,
    resolve: payment.resolve,
    checked: payment.checked,
    paymentError,
    balanceFailed,
    loadBalance,
  }
}

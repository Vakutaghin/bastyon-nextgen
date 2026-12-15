import { computed, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { userErrorText } from '@/helpers/common/user-error'
import { appToast } from '@/services/toast/app-toast'
import { useBoostStore } from '@/stores/boost-store'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { DEFAULT_TX_FEE, fromSatoshis, toSatoshis } from '@/blockchain/constants/transactions'
import { useSpendableBalance } from '@/features/money/use-spendable-balance'
import { usePaymentReview } from '@/features/money/use-payment-review'
import { PaymentCancelled } from '@/blockchain/core/transactions/payment-review'
import { BroadcastStatusUnknownError } from '@/blockchain/core/transactions/transaction-sender'
import {
  BOOST_MIN_PKOIN,
  boostAmountFor,
  boostProbability,
  boostShares,
  type BoostStanding,
} from '@/helpers/content/boost'
import { formatPkoinAmount } from '@/helpers/common/pkoin-formatter'
import { fetchBoostFeed } from '@/services/boost-feed'
import { bcp47, LOCALE_NAMES, SUPPORTED_LOCALES, type Locale } from '@/i18n'
/** Быстрые суммы, PKOIN: от минимума старого клиента. */
export const PRESETS = [BOOST_MIN_PKOIN, 5, 10, 25]

export function useBoost(onSent?: () => void, requireReview = false) {
  const { t, locale } = useI18n()
  const boostStore = useBoostStore()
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
  } = useSpendableBalance(() => boostStore.isOpen)
  /** Бусты ленты языка поста; `null` — ещё не пришли или не удалось. */
  const standings = ref<BoostStanding[] | null>(null)
  const standingsLoading = ref(false)

  const postId = computed<string>(() => boostStore.target?.postId ?? '')
  const preview = computed<string>(() => boostStore.target?.preview ?? '')
  const language = computed<string>(() => boostStore.target?.language ?? '')
  /** Название языка поста: прогноз считаем только для языков лент приложения. */
  const languageName = computed<string>(() =>
    (SUPPORTED_LOCALES as readonly string[]).includes(language.value)
      ? LOCALE_NAMES[language.value as Locale]
      : ''
  )
  const minLabel = formatPkoinAmount(BOOST_MIN_PKOIN)

  const numericAmount = computed<number>(() => Number(amount.value))

  /** Монет не хватает на сумму вместе с комиссией сети. */
  const insufficient = computed<boolean>(
    () =>
      balance.value !== null &&
      numericAmount.value >= BOOST_MIN_PKOIN &&
      toSatoshis(numericAmount.value) + toSatoshis(DEFAULT_TX_FEE) > toSatoshis(balance.value)
  )

  const validationError = computed<string | null>(() => {
    if (!amount.value) return null
    const n = numericAmount.value
    if (
      !/^\d+(?:\.\d{0,8})?$/.test(String(amount.value)) ||
      !Number.isSafeInteger(Math.round(n * 1e8)) ||
      n <= 0
    )
      return t('boost.errAmount')
    if (n < BOOST_MIN_PKOIN) return t('boost.errMin', { min: minLabel })
    if (insufficient.value) return t('boost.errInsufficient')
    return null
  })

  const canSend = computed<boolean>(
    () =>
      !sending.value &&
      (!requireReview || !!authStore.getKeyPair) &&
      !!authStore.getUserAddress &&
      !!postId.value &&
      numericAmount.value >= BOOST_MIN_PKOIN &&
      !validationError.value
  )

  /** Сколько у поста уже набрано бустов за сутки, PKOIN. */
  const currentBoost = computed<number>(() =>
    standings.value ? fromSatoshis(boostShares(standings.value, postId.value).own) : 0
  )

  /** Вероятность с учётом введённой суммы; `null` — посчитать нельзя. */
  const forecast = computed<number | null>(() => {
    if (!languageName.value || !standings.value) return null
    const add = validationError.value ? 0 : numericAmount.value || 0
    return boostProbability(standings.value, postId.value, add)
  })

  /** Сколько нужно для 100 %, но не меньше минимума; 0 — уже 100 %. */
  const fullAmount = computed<number>(() => {
    if (!standings.value) return 0
    const needed = boostAmountFor(standings.value, postId.value, 1)
    return needed > 0 ? Math.max(needed, BOOST_MIN_PKOIN) : 0
  })

  function formatPercent(value: number): string {
    return new Intl.NumberFormat(bcp47(String(locale.value)), {
      style: 'percent',
      maximumFractionDigits: 1,
    }).format(value)
  }

  async function loadStandings(request: number): Promise<void> {
    standings.value = null
    if (!languageName.value) return
    standingsLoading.value = true

    try {
      const boosts = await fetchBoostFeed(language.value)
      // Окно уже открыли для другого поста — этот ответ не нужен.
      if (request !== generation) return
      standings.value = boosts
        .filter((b): b is { txid: string; boost: number } => !!b.txid && Number.isFinite(b.boost))
        .map((b) => ({ txid: b.txid, boost: b.boost }))
    } catch (e) {
      console.warn('[Boost] boost feed load failed', e)
    } finally {
      if (request === generation) standingsLoading.value = false
    }
  }

  watch(
    () => authStore.getUserAddress,
    () => {
      if (boostStore.isOpen) boostStore.close()
    },
    { flush: 'sync' }
  )
  watch(
    [() => boostStore.isOpen, () => boostStore.target],
    ([open]) => {
      generation++
      payment.resolve(false)
      paymentError.value = ''
      sending.value = false
      standingsLoading.value = false
      amount.value = ''
      if (open) {
        void loadStandings(generation)
      }
    },
    { flush: 'sync', immediate: true }
  )
  onScopeDispose(() => {
    generation++
  })

  function handleCancel() {
    if (!sending.value) boostStore.close()
  }

  async function onSend() {
    if (!boostStore.isOpen || !canSend.value) return
    const mine = generation
    const sender = authStore.getUserAddress
    const id = postId.value
    const value = numericAmount.value
    const text = preview.value
    paymentError.value = ''
    sending.value = true
    try {
      const { boostPost } = await import('@/blockchain/core/actions/boost-action')
      if (mine !== generation || sender !== authStore.getUserAddress) return
      if (requireReview)
        await boostPost(
          id,
          value,
          text || undefined,
          payment.review(() => mine === generation)
        )
      else await boostPost(id, value, text || undefined)
      if (mine !== generation) return
      appToast.success({ message: t('boost.sentToast') })
      boostStore.close()
      onSent?.()
    } catch (e) {
      if (mine !== generation || e instanceof PaymentCancelled) return
      const message = userErrorText(e, t('boost.errFailed'))
      if (requireReview)
        paymentError.value =
          message + (e instanceof BroadcastStatusUnknownError && e.txid ? ' ' + e.txid : '')
      else appToast.error({ message })
    } finally {
      if (mine === generation) sending.value = false
    }
  }
  return {
    boostStore,
    amount,
    quote: payment.quote,
    checked: payment.checked,
    resolve: payment.resolve,
    paymentError,
    balanceFailed,
    reloadBalance,
    sending,
    formattedBalance,
    balance,
    standingsLoading,
    preview,
    languageName,
    minLabel,
    numericAmount,
    insufficient,
    validationError,
    canSend,
    currentBoost,
    forecast,
    fullAmount,
    formatPercent,
    handleCancel,
    onSend,
  }
}

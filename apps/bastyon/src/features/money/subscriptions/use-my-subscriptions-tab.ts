import { computed, ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { paidPurchaseSupported, usePaidSubscriptionsStore } from '@/stores/paid-subscriptions-store'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { summarize } from '@/helpers/paid-subscription/ledger'
import type { PaidCounterparty } from '@/helpers/paid-subscription/ledger'

export function useMySubscriptions() {
  const { t } = useI18n()
  const store = usePaidSubscriptionsStore()
  const relations = useUserRelationsStore()

  /** Платежи и цены всех авторов загружены. */
  const pricesLoaded = ref(false)
  const failed = computed(
    () =>
      store.myPaymentsError ||
      (pricesLoaded.value && store.allMyPayments.some((p) => store.priceFailed(p.to)))
  )
  const ready = computed(() => store.myPayments !== null && pricesLoaded.value)

  const rows = computed<PaidCounterparty[]>(() =>
    ready.value ? summarize(store.allMyPayments, 'to', (a) => store.priceOf(a) ?? 0, store.now) : []
  )

  async function load(force = false): Promise<void> {
    pricesLoaded.value = false
    await store.ensureMyPayments(force)
    const authors = new Set(store.allMyPayments.map((p) => p.to))
    await Promise.all([...authors].map((a) => store.ensurePrice(a, force)))
    pricesLoaded.value = true
  }

  /** «Продлить» — пока срок идёт и есть что доплатить; «Оформить снова» — когда кончился. */
  function actionFor(row: PaidCounterparty): string {
    if (!paidPurchaseSupported() || store.priceFailed(row.address) || store.myPaymentsError)
      return ''
    const status = row.status
    if (status.kind === 'active' && status.offers.length) return t('paidSubscriptions.mine.extend')
    if (status.kind === 'inactive' && status.offers.length) return t('paidSubscriptions.mine.renew')
    return ''
  }

  /** Оплачено, но нет обычной подписки — платные посты не откроются. */
  function warningFor(row: PaidCounterparty): string | undefined {
    const paid = row.status.kind === 'active' || row.status.kind === 'open'
    return paid && !relations.isSubscribed(row.address)
      ? t('paidSubscriptions.mine.notFollowing')
      : undefined
  }

  onMounted(() => {
    void load()
  })

  return { failed, t, store, ready, load, rows, actionFor, warningFor }
}

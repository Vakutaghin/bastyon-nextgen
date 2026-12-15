import { computed, ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { summarize, sumSince, yearAgo } from '@/helpers/paid-subscription/ledger'
import { usePaidSubscriptionsStore } from '@/stores/paid-subscriptions-store'
import { useMySubscribers } from './use-my-subscribers'

export function useSubscriberStats() {
  const { t } = useI18n()
  const authStore = useAuthStore()
  const store = usePaidSubscriptionsStore()
  const { payments, followers, loading, failed, load } = useMySubscribers()

  const me = computed(() => authStore.getUserAddress || '')
  const showEnded = ref(false)

  /**
   * Сроки — по цене, которую видят подписчики: подтверждённой сетью. Пока
   * новая цена не в блоке, их клиенты считают по старой.
   */
  const price = computed(() => store.confirmedPriceOf(me.value) ?? store.priceOf(me.value) ?? 0)

  const rows = computed(() =>
    payments.value ? summarize(payments.value, 'from', () => price.value, store.now) : []
  )
  const active = computed(() => rows.value.filter((r) => r.status.kind === 'active'))
  const ended = computed(() => rows.value.filter((r) => r.status.kind !== 'active'))

  const incomeMonth = computed(() => sumSince(payments.value ?? [], store.now - 30 * 86400))
  const incomeYear = computed(() => sumSince(payments.value ?? [], yearAgo(store.now)))

  /** Заплатил, но не подписан — платные посты не видит. */
  function warningFor(address: string): string | undefined {
    const list = followers.value
    return list && !list.has(address) ? t('paidSubscriptions.subscribers.notFollowing') : undefined
  }

  function reload(): void {
    void load(me.value)
  }

  onMounted(() => {
    void store.ensurePrice(me.value)
    reload()
  })

  const priceKnown = computed(() => store.confirmedPriceOf(me.value) !== undefined)
  return {
    priceKnown,
    t,
    loading,
    failed,
    payments,
    reload,
    active,
    ended,
    showEnded,
    rows,
    warningFor,
    incomeMonth,
    incomeYear,
  }
}

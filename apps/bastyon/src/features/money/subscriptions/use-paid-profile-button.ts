import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { usePaidSubscriptionsStore } from '@/stores/paid-subscriptions-store'
import { requireAuth } from '@/composables/use-auth-gate'
import { SATOSHI } from '@/helpers/paid-subscription/plans'
import { formatPkoin, formatTermDate } from '@/helpers/paid-subscription/format'

export function usePaidProfileButton(props: {
  address: string
  settings?: Record<string, unknown> | null
}) {
  const { t } = useI18n()
  const authStore = useAuthStore()
  const store = usePaidSubscriptionsStore()

  const isOwn = computed(() => !!props.address && props.address === authStore.getUserAddress)
  const price = computed(() => store.priceOf(props.address))

  const activeUntil = computed<number | null>(() => {
    const status = store.statusFor(props.address)
    return status?.kind === 'active' ? status.until : null
  })

  const perMonth = computed(() =>
    price.value && price.value > 0 ? formatPkoin(price.value * SATOSHI) : ''
  )

  const perMonthLabel = computed(() =>
    t('paidSubscriptions.perMonthShort', { price: perMonth.value })
  )

  const subLabel = computed(() =>
    activeUntil.value !== null
      ? t('paidSubscriptions.profile.until', { date: formatTermDate(activeUntil.value) })
      : perMonthLabel.value
  )

  // Цена — из уже загруженных настроек профиля, иначе спросим ноду.
  watch(
    () => [props.address, props.settings, authStore.getUserAddress] as const,
    ([address, settings]) => {
      if (!address) return
      if (settings) store.rememberSettings(address, settings)
      else void store.ensurePrice(address)
      if (authStore.getUserAddress && address !== authStore.getUserAddress) {
        void store.ensureMyPayments()
      }
    },
    { immediate: true }
  )

  function openModal(): void {
    requireAuth(() => store.openModal(props.address))
  }

  return { t, price, isOwn, activeUntil, subLabel, openModal }
}

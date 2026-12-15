import { useAuthStore } from '@/blockchain'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { userErrorText } from '@/helpers/common/user-error'
import { usePaidSubscriptionsStore } from '@/stores/paid-subscriptions-store'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { requireAuth } from '@/composables/use-auth-gate'
import { SATOSHI } from '@/helpers/paid-subscription/plans'
import { formatPkoin } from '@/helpers/paid-subscription/format'

export function usePaidPostNotice(props: { author: string }) {
  const { t } = useI18n()
  const store = usePaidSubscriptionsStore()
  const auth = useAuthStore()
  const relations = useUserRelationsStore()

  const access = computed(() => store.accessFor(props.author))
  const price = computed(() => store.priceOf(props.author))

  const text = computed<string>(() => {
    switch (access.value) {
      case 'checking':
        return t('paidSubscriptions.post.checking')
      case 'follow':
        // Автор отключил подписку — пост открыт его подписчикам.
        return (price.value ?? 0) < 0
          ? t('paidSubscriptions.post.followOpen')
          : t('paidSubscriptions.post.follow')
      case 'unavailable':
        return t('paidSubscriptions.post.unavailable')
      case 'error':
        return t('paidSubscriptions.post.error')
      case 'guest':
        return t('paidSubscriptions.post.guest')
      case 'unsupported':
        return t('paidSubscriptions.post.unsupported')
      default:
        return t('paidSubscriptions.post.buy')
    }
  })

  /** Цена второй строкой кнопки; без цены — одна подпись. */
  const perMonth = computed(() =>
    price.value && price.value > 0
      ? t('paidSubscriptions.perMonthShort', { price: formatPkoin(price.value * SATOSHI) })
      : ''
  )

  watch(
    [() => props.author, () => auth.getUserAddress],
    () => {
      void store.ensurePrice(props.author)
      void store.ensureMyPayments()
    },
    { immediate: true }
  )

  function openModal(): void {
    // Гость сначала входит, потом окно откроется само.
    requireAuth(() => store.openModal(props.author))
  }

  async function follow(): Promise<void> {
    try {
      await relations.subscribe(props.author)
    } catch (e) {
      appToast.error({ message: userErrorText(e, t('paidSubscriptions.errFailed')) })
    }
  }

  function retry(): void {
    void store.ensurePrice(props.author, true)
    void store.ensureMyPayments(true)
  }

  return { t, relations, access, text, perMonth, follow, retry, openModal }
}

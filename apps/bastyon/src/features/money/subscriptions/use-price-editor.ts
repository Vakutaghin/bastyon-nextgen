import { computed, watch, ref, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { appToast } from '@/services/toast/app-toast'
import { userErrorText } from '@/helpers/common/user-error'
import { usePaidSubscriptionsStore } from '@/stores/paid-subscriptions-store'
import { isValidPrice } from '@/helpers/paid-subscription/plans'
import type { DialogOptions } from '@/services/dialog-types'

export function usePriceEditor(ask: (options: DialogOptions) => void) {
  /** Пока сеть не подтвердила новую цену, спрашиваем ноду раз в 20 секунд. */
  const PENDING_POLL_MS = 20_000

  const { t } = useI18n()
  const authStore = useAuthStore()
  const store = usePaidSubscriptionsStore()

  const owner = authStore.getUserAddress
  const me = computed(() => (owner === authStore.getUserAddress ? owner || '' : ''))
  const current = computed(() => store.priceOf(me.value))

  const input = ref('')
  const saving = computed(() => store.priceSaving || !!store.pricePending)
  let disposed = false
  const numeric = computed(() => Number(input.value))
  const valid = computed(() => /^[0-9]+$/.test(input.value) && isValidPrice(numeric.value))
  const canSave = computed(
    () =>
      current.value !== undefined && valid.value && numeric.value !== current.value && !saving.value
  )

  // Поле — с текущей ценой, когда она пришла (и после смены).
  watch(
    current,
    (price) => {
      input.value = price && price > 0 ? String(price) : ''
    },
    { immediate: true }
  )

  let poll: ReturnType<typeof setInterval> | null = null
  watch(
    () => !!store.pricePending,
    (pending) => {
      if (pending && !poll) {
        poll = setInterval(() => void store.ensurePrice(me.value, true), PENDING_POLL_MS)
      } else if (!pending && poll) {
        clearInterval(poll)
        poll = null
      }
    },
    { immediate: true }
  )
  onBeforeUnmount(() => {
    disposed = true
    if (poll) clearInterval(poll)
  })

  async function save(value: number): Promise<void> {
    if (disposed || saving.value || !me.value) return
    try {
      await store.savePrice(value)
      if (disposed) return
      appToast.success({
        message:
          value > 0 ? t('paidSubscriptions.price.saved') : t('paidSubscriptions.price.disabled'),
      })
    } catch (e) {
      if (disposed) return
      appToast.error({ message: userErrorText(e, t('paidSubscriptions.errFailed')) })
    }
  }

  function submit(): void {
    if (!canSave.value) return
    const value = numeric.value
    // Новая цена действует и для уже оплативших: у кого теперь не хватает — посты закроются.
    if (current.value !== undefined && current.value > 0) {
      ask({
        title: t('paidSubscriptions.price.changeTitle'),
        content:
          t('paidSubscriptions.perMonth', { price: value }) +
          '. ' +
          t('paidSubscriptions.price.changeConfirm'),
        okText: t('paidSubscriptions.price.save'),
        cancelText: t('paidSubscriptions.cancel'),
        onOk: () => save(value),
      })
      return
    }
    void save(value)
  }

  function confirmDisable(): void {
    if (saving.value || !current.value || current.value < 0) return
    ask({
      title: t('paidSubscriptions.price.disableTitle'),
      content: t('paidSubscriptions.price.disableConfirm'),
      okText: t('paidSubscriptions.price.disable'),
      danger: true,
      cancelText: t('paidSubscriptions.cancel'),
      onOk: () => save(-1),
    })
  }

  const priceFailed = computed(() => store.priceFailed(me.value))
  function reloadPrice() {
    void store.ensurePrice(me.value, true)
  }
  return {
    priceFailed,
    reloadPrice,
    t,
    current,
    store,
    input,
    saving,
    canSave,
    numeric,
    valid,
    submit,
    confirmDisable,
  }
}

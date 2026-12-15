import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountEarnings } from '@/composables/use-wallet-queries'

export function useWalletEarnings() {
  const { t } = useI18n()
  const { earnings, isLoading, error, refetch } = useAccountEarnings()

  /** Форматирует PKOIN-число: до 8 знаков, без хвостовых нулей. */
  function formatAmount(value: number): string {
    if (!Number.isFinite(value) || value === 0) return '0'
    return value.toFixed(8).replace(/\.?0+$/, '')
  }

  // Нода (getaccountearning) считает только входящее с чужих адресов:
  // lottery — выходы coinstake (награды лотереи), donation — монеты,
  // приложенные к комментариям (транзакции комментариев), transfer — обычные
  // переводы, в том числе чаевые. Подписи раньше говорили «донаты» и
  // «совершено переводов», и чаевые искали не там.
  const cards = computed(() => {
    const e = earnings.value
    if (!e) return []
    return [
      { key: 'lottery', label: t('wallet.earningsLottery'), value: formatAmount(e.lottery) },
      { key: 'donation', label: t('wallet.earningsDonation'), value: formatAmount(e.donation) },
      { key: 'transfer', label: t('wallet.earningsTransfer'), value: formatAmount(e.transfer) },
    ]
  })

  return { t, earnings, isLoading, error, refetch, cards }
}

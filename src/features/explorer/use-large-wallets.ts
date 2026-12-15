import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLargeWallets } from '@/composables/use-large-wallets'
import { userNameIfKnown } from '@/services/user-names'
import { formatExplorerNumber } from '@/features/explorer/format-explorer'
import { emissionShare, formatShare, totalBalance } from '@/helpers/explorer/large-wallets'

export function useWalletRanking() {
  const { t } = useI18n()

  /** Сколько строк видно до «Показать все». */
  const SHORT = 20

  const expanded = ref(false)

  const { rows, emission, blocksTotal, blocksDone, balancesLeft, loading, failed } =
    useLargeWallets()

  const visibleRows = computed(() => (expanded.value ? rows.value : rows.value.slice(0, SHORT)))

  const emissionLabel = computed(() => `${formatExplorerNumber(emission.value)} PKOIN`)

  /** Пока идёт проверка — прогресс, потом — сколько нашли и сколько у них вместе. */
  const hint = computed(() => {
    if (loading.value) {
      if (!blocksTotal.value) return ''
      const progress = t('explorerPage.walletsProgress', {
        done: blocksDone.value,
        total: blocksTotal.value,
      })
      return balancesLeft.value
        ? `${progress} · ${t('explorerPage.walletsBalancesLeft', { n: balancesLeft.value })}`
        : progress
    }
    const n = rows.value.length
    if (!n) return ''
    const sum = totalBalance(rows.value)
    return t(
      'explorerPage.walletsSummary',
      {
        n,
        sum: formatExplorerNumber(Math.round(sum)),
        share: formatShare(emissionShare(sum, emission.value)),
      },
      n
    )
  })

  /** Имя аккаунта, если у адреса он есть: подписи догружаются пачками. */
  function nameOf(address: string): string {
    return userNameIfKnown(address)
  }

  return {
    SHORT,
    expanded,
    rows,
    blocksTotal,
    loading,
    failed,
    visibleRows,
    emissionLabel,
    hint,
    nameOf,
    t,
  }
}

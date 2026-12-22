import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { userAvatar, userName } from '@/services/user-names'
import { formatPkoin, formatTermDate } from '@/helpers/paid-subscription/format'
import type { PaidCounterparty } from '@/helpers/paid-subscription/ledger'

export function useCounterpartyRow(props: { row: PaidCounterparty }) {
  const { t } = useI18n()

  const name = computed(() => userName(props.row.address))
  const avatar = computed(() => userAvatar(props.row.address))
  const profileRoute = computed(() => ({
    name: 'profile',
    params: { userName: props.row.address },
  }))

  const term = computed<string>(() => {
    const status = props.row.status
    if (status.kind === 'active') {
      return t('paidSubscriptions.page.activeUntil', { date: formatTermDate(status.until) })
    }
    if (status.kind === 'open') return t('paidSubscriptions.page.authorOff')
    if (status.kind === 'unavailable') return t('paidSubscriptions.page.noPrice')
    return status.endedAt
      ? t('paidSubscriptions.page.ended', { date: formatTermDate(status.endedAt) })
      : t('paidSubscriptions.page.notPaid')
  })

  const details = computed<string[]>(() => {
    const { row } = props
    const lines: string[] = []
    if (row.status.kind === 'active') {
      lines.push(
        t('paidSubscriptions.page.plan', { plan: t(`paidSubscriptions.plans.${row.status.plan}`) })
      )
    }
    lines.push(
      t('paidSubscriptions.page.last', {
        amount: formatPkoin(row.last.amount),
        date: formatTermDate(row.last.time),
      })
    )
    if (row.payments.length > 1) {
      lines.push(t('paidSubscriptions.page.yearTotal', { amount: formatPkoin(row.total) }))
    }
    return lines
  })

  return { name, avatar, profileRoute, term, details }
}

import type { ChartSeries } from './render-chart'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ACTIVITY_SERIES,
  ENGAGEMENT_SERIES,
  PUBLICATION_SERIES,
  PUBLICATION_TYPES,
  TRANSFER_SERIES,
  periodStart,
  nextPeriod,
  type ChartPoint,
} from '@/features/explorer/stats/stats-model'
import { formatValue } from '@/features/explorer/stats/chart-format'
import { useStatsCharts } from '@/features/explorer/stats/use-stats-charts'
import { useChainSamples, useWeekAccounts } from '@/features/explorer/stats/use-network-stats'

export function useStatistics() {
  const { t, locale } = useI18n()
  const { period, stats, perDay, days, total, chart, sumOf } = useStatsCharts()

  const activity = chart(ACTIVITY_SERIES)
  const publications = chart(PUBLICATION_SERIES)
  const engagement = chart(ENGAGEMENT_SERIES, true)
  const transfers = chart(TRANSFER_SERIES)

  const fmt = (n: number | null, digits = 0) => formatValue(n, locale.value, digits)
  const daily = (n: number) => (days.value ? n / days.value : 0)

  /** Общие для графиков периода свойства. */
  const common = computed(() => ({
    granularity: period.granularity.value,
    unitHint: perDay.value ? t('explorerStats.perDay') : '',
    loading: stats.loading.value,
    error: stats.error.value,
    onRetry: stats.retry,
  }))

  const perDayHint = computed(() => (perDay.value ? t('explorerStats.perDayAverage') : ''))

  const activitySubtitle = computed(() =>
    total.value
      ? t('explorerStats.activitySubtitle', {
          total: fmt(total.value),
          perDay: fmt(daily(total.value)),
        })
      : ''
  )
  const transfersSubtitle = computed(() => {
    const n = sumOf([1])
    return n
      ? t('explorerStats.transfersSubtitle', { total: fmt(n), perDay: fmt(daily(n), 1) })
      : ''
  })

  // --- Аккаунты: всего и новые по суткам за последнюю неделю ----------------
  const accounts = useWeekAccounts()
  const accountsSeries = computed<ChartSeries[]>(() => [
    { key: 'added', label: t('explorerStats.series.newAccounts'), color: 'var(--ui-series-5)' },
  ])
  const accountsPoints = computed<ChartPoint[]>(() => {
    const byDay = new Map<number, number>()
    for (const p of accounts.points.value) {
      const day = periodStart(p.t + (p.end - p.t) / 2, 'day')
      byDay.set(day, (byDay.get(day) ?? 0) + p.added)
    }
    return [...byDay]
      .sort((a, b) => a[0] - b[0])
      .map(([day, added]) => ({ t: day, end: nextPeriod(day, 'day'), values: { added } }))
  })
  const weekAdded = computed(() => accounts.points.value.reduce((s, p) => s + p.added, 0))
  const accountsSubtitle = computed(() =>
    accounts.total.value
      ? t('explorerStats.accountsSubtitle', {
          total: fmt(accounts.total.value),
          n: fmt(weekAdded.value),
        })
      : ''
  )

  // --- Выпуск монет и сложность стейкинга по выборке блоков -----------------
  const chainSamples = useChainSamples(period.range)
  const samplePoints = (pick: 'emission' | 'difficulty') =>
    chainSamples.samples.value
      .filter((s) => s[pick] !== null)
      .map((s) => ({ t: s.t, end: s.t, values: { [pick]: s[pick] } }))
  const emissionPoints = computed<ChartPoint[]>(() => samplePoints('emission'))
  const difficultyPoints = computed<ChartPoint[]>(() => samplePoints('difficulty'))
  const emissionSeries = computed<ChartSeries[]>(() => [
    { key: 'emission', label: t('explorerStats.series.emission'), color: 'var(--ui-series-6)' },
  ])
  const difficultySeries = computed<ChartSeries[]>(() => [
    { key: 'difficulty', label: t('explorerStats.series.difficulty'), color: 'var(--ui-series-7)' },
  ])
  const emissionSubtitle = computed(() => {
    const pts = emissionPoints.value
    const first = pts[0]?.values.emission
    const last = pts[pts.length - 1]?.values.emission
    if (!first || !last || pts.length < 2) return ''
    return t('explorerStats.emissionSubtitle', {
      total: fmt(last),
      added: fmt(last - first),
      percent: fmt(((last - first) / first) * 100, 1),
    })
  })

  // --- Карточки итогов ------------------------------------------------------
  const cards = computed(() => {
    const loaded = stats.points.value.length > 0
    const pubs = sumOf(PUBLICATION_TYPES)
    const ratings = sumOf([300, 301])
    return [
      {
        key: 'tx',
        label: t('explorerStats.cards.transactions'),
        value: loaded ? fmt(total.value) : null,
        hint: loaded ? t('explorerStats.cards.perDay', { n: fmt(daily(total.value)) }) : '',
      },
      {
        key: 'publications',
        label: t('explorerStats.cards.publications'),
        value: loaded ? fmt(pubs) : null,
        hint: loaded ? t('explorerStats.cards.perDay', { n: fmt(daily(pubs), 1) }) : '',
      },
      {
        key: 'ratings',
        label: t('explorerStats.cards.ratings'),
        value: loaded ? fmt(ratings) : null,
        hint:
          loaded && pubs
            ? t('explorerStats.cards.perPublication', { n: fmt(sumOf([300]) / pubs, 1) })
            : '',
      },
      {
        key: 'accounts',
        label: t('explorerStats.cards.accounts'),
        value: accounts.total.value === null ? null : fmt(accounts.total.value),
        hint:
          accounts.total.value === null
            ? ''
            : t('explorerStats.cards.weekAdded', { n: fmt(weekAdded.value) }),
      },
    ]
  })

  return {
    t,
    perDay,
    activity,
    publications,
    engagement,
    transfers,
    common,
    perDayHint,
    activitySubtitle,
    transfersSubtitle,
    accounts,
    accountsSeries,
    accountsPoints,
    accountsSubtitle,
    chainSamples,
    emissionPoints,
    difficultyPoints,
    emissionSeries,
    difficultySeries,
    emissionSubtitle,
    cards,
  }
}

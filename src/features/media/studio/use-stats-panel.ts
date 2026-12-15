import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDuration } from '@/services/video-uploader/utils/video-formatter'
import { dateLocale } from '@/helpers/common/date-formatter'
import { formatCount, formatWatchTime } from '@/features/media/studio-format'
import type { ServerVideo } from './use-server-videos'
import { STATS_RANGES, useVideoStats, type VideoStatsDeps } from './use-video-stats'
import type { ChartPoint } from './use-stats-chart'
export interface StatsPanelProps {
  video: ServerVideo
  /** Просмотры за всё время — из сведений ролика. */
  views: number | null
  active: boolean
  deps?: Partial<VideoStatsDeps>
}
export function useStatsPanel(props: StatsPanelProps) {
  const { t } = useI18n()

  const stats = useVideoStats(toRef(props, 'video'), {
    active: toRef(props, 'active'),
    deps: props.deps,
  })

  const rangeOptions = computed(() =>
    STATS_RANGES.map((range) => ({
      value: range,
      label:
        range === 'all'
          ? t('mediaStudio.stats.periodAll')
          : t('mediaStudio.stats.periodDays', { n: Number(range) }, Number(range)),
    }))
  )

  /** Подпись точки по шагу, который выбрал сервер: месяцы, дни, часы, минуты. */
  function pointLabel(iso: string, interval: string): string {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return iso
    const locale = dateLocale()
    if (/month/.test(interval))
      return date.toLocaleDateString(locale, { month: 'short', year: 'numeric' })
    if (/day/.test(interval))
      return date.toLocaleDateString(locale, { day: 'numeric', month: 'short' })
    return date.toLocaleString(locale, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  /** Время просмотра на графике — в минутах или часах, чтобы деления были круглыми. */
  const watchUnit = computed<{ seconds: number; unit: 'second' | 'minute' | 'hour' }>(() => {
    const max = Math.max(0, ...(stats.series.value?.data.map((point) => point.value) ?? []))
    if (max >= 2 * 3600) return { seconds: 3600, unit: 'hour' }
    if (max >= 120) return { seconds: 60, unit: 'minute' }
    return { seconds: 1, unit: 'second' }
  })

  const watchTime = computed(() => stats.metric.value === 'aggregateWatchTime')

  const seriesPoints = computed<ChartPoint[]>(() => {
    const series = stats.series.value
    if (!series) return []
    const scale = watchTime.value ? watchUnit.value.seconds : 1
    return series.data.map((point, index) => ({
      x: index,
      label: pointLabel(point.date, series.groupInterval),
      value: point.value / scale,
    }))
  })

  const chartTitle = computed(() =>
    watchTime.value ? t('mediaStudio.stats.watchTime') : t('mediaStudio.stats.viewers')
  )

  const unitFormat = (unit: 'second' | 'minute' | 'hour', value: number): string =>
    new Intl.NumberFormat(dateLocale(), {
      style: 'unit',
      unit,
      unitDisplay: 'short',
      maximumFractionDigits: 1,
    }).format(value)

  const seriesValue = (value: number): string =>
    watchTime.value ? formatWatchTime(value * watchUnit.value.seconds) : formatCount(value)
  const seriesTick = (value: number): string =>
    watchTime.value ? unitFormat(watchUnit.value.unit, value) : formatCount(value)

  const percent = (value: number): string =>
    new Intl.NumberFormat(dateLocale(), { style: 'percent', maximumFractionDigits: 0 }).format(
      value / 100
    )

  const retentionPoints = computed<ChartPoint[]>(() =>
    stats.retention.value.map((point) => ({
      x: point.second,
      label: formatDuration(point.second),
      value: point.retentionPercent,
    }))
  )

  /** Страны по числу зрителей; дальше восьмой — «Другие». */
  const COUNTRIES_SHOWN = 8
  const countries = computed(() => {
    const list = stats.overall.value?.countries ?? []
    const total = list.reduce((sum, country) => sum + country.viewers, 0) || 1
    let names: Intl.DisplayNames | null = null
    try {
      names = new Intl.DisplayNames([dateLocale()], { type: 'region' })
    } catch {
      names = null
    }
    const nameOf = (code: string): string => {
      try {
        return names?.of(code.toUpperCase()) ?? code
      } catch {
        return code
      }
    }
    const shown = list.slice(0, COUNTRIES_SHOWN)
    const rest = list.slice(COUNTRIES_SHOWN).reduce((sum, country) => sum + country.viewers, 0)
    const rows = shown.map((country) => ({
      key: country.isoCode,
      name: nameOf(country.isoCode),
      viewers: country.viewers,
    }))
    if (rest) rows.push({ key: '*', name: t('mediaStudio.stats.otherCountries'), viewers: rest })
    return rows.map((row) => ({ ...row, share: `${Math.round((row.viewers / total) * 100)}%` }))
  })
  return {
    t,
    stats,
    rangeOptions,
    chartTitle,
    seriesPoints,
    seriesValue,
    seriesTick,
    retentionPoints,
    percent,
    countries,
  }
}

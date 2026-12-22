import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { bcp47 } from '@/i18n'
import { heatmapCells, type HeatCell } from '@/features/explorer/stats/heatmap'
import { formatValue } from '@/features/explorer/stats/chart-format'
import { useWeekHours } from '@/features/explorer/stats/use-network-stats'

export function useHeatmap() {
  const { t, locale } = useI18n()
  const { points, isLoading } = useWeekHours()

  const cells = computed(() => heatmapCells(points.value))
  const range = computed(() => {
    const values = cells.value.map((c) => c.value).filter((v): v is number => v !== null)
    return { min: Math.min(...values), max: Math.max(...values) }
  })
  const peak = computed(() =>
    cells.value.reduce<HeatCell | null>(
      (best, c) => (c.value !== null && (!best || c.value > (best.value ?? 0)) ? c : best),
      null
    )
  )

  /** Понедельник — 5 января 2026 года; имена дней — по языку интерфейса. */
  function weekdayName(weekday: number, style: 'short' | 'long' = 'short'): string {
    return new Intl.DateTimeFormat(bcp47(locale.value), { weekday: style }).format(
      new Date(2026, 0, 5 + weekday)
    )
  }

  function cellWhen(cell: HeatCell): string {
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${weekdayName(cell.weekday, 'long')}, ${pad(cell.hour)}:00–${pad((cell.hour + 1) % 24)}:00`
  }

  function cellLabel(cell: HeatCell): string {
    const value = cell.value === null ? '—' : formatValue(cell.value, locale.value)
    return `${cellWhen(cell)}: ${value}`
  }

  return { t, locale, points, isLoading, cells, range, peak, weekdayName, cellWhen, cellLabel }
}

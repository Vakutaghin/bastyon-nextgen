import { computed, ref, watch } from 'vue'
import { formatDateTimeExact, dateLocale } from '@/helpers/common/date-formatter'
import {
  nearestPriceIndex,
  usePkoinMarket,
  type MarketOptions,
} from '@/features/money/use-pkoin-market'

export function useRateChart(options?: MarketOptions) {
  const market = usePkoinMarket(options)
  const { stats, chartDataRef: data } = market
  const index = ref<number>()
  watch(data, () => {
    index.value = undefined
  })
  const points = computed(() => {
    const range = stats.value
    const first = data.value[0]
    const last = data.value[data.value.length - 1]
    if (!range || !first || !last) return []
    const duration = last[0] - first[0]
    const spread = range.high - range.low
    return data.value.map(([time, price]) => ({
      x: duration ? (600 * (time - first[0])) / duration : 300,
      y: spread ? 12 + (136 * (range.high - price)) / spread : 80,
      time,
      price,
    }))
  })
  const path = computed(() =>
    points.value.map(({ x, y }, i) => (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2)).join(' ')
  )
  const selected = computed(() => points.value[index.value ?? points.value.length - 1])
  const quote = computed(() =>
    selected.value
      ? formatDateTimeExact(selected.value.time / 1000) + ' - $' + selected.value.price.toFixed(4)
      : ''
  )
  const dates = computed(() => {
    const first = data.value[0],
      last = data.value[data.value.length - 1]
    if (!first || !last || first[0] === last[0]) return []
    const fmt = new Intl.DateTimeFormat(
      dateLocale(),
      market.periodDays.value === 1
        ? { hour: '2-digit', minute: '2-digit' }
        : { day: 'numeric', month: 'short' }
    )
    return [first[0], (first[0] + last[0]) / 2, last[0]].map((time) => fmt.format(time))
  })
  function locate(event: PointerEvent) {
    const first = data.value[0],
      last = data.value[data.value.length - 1]
    if (!first || !last) return
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
    const ratio = (event.clientX - box.left) / box.width
    index.value = nearestPriceIndex(data.value, first[0] + ratio * (last[0] - first[0]))
  }
  function move(by: number) {
    const end = points.value.length - 1
    index.value = Math.min(end, Math.max(0, (index.value ?? end) + by))
  }
  function percent(n: number) {
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%'
  }
  return { ...market, dates, points, path, selected, quote, index, locate, move, percent }
}

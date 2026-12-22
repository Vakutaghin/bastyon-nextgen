import { computed, ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useI18n } from 'vue-i18n'
import { UserError, userErrorText } from '@/helpers/common/user-error'
import { appFetch } from '@/helpers/api/request'
const COINGECKO_API = 'https://api.coingecko.com/api/v3/coins/pocketcoin/market_chart'

export type RatePoint = [number, number]
export function marketPrices(value: unknown): RatePoint[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(
      (item): item is RatePoint =>
        Array.isArray(item) &&
        Number.isFinite(item[0]) &&
        Math.abs(item[0]) <= 8.64e15 &&
        Number.isFinite(item[1]) &&
        item[1] > 0
    )
    .sort((a, b) => a[0] - b[0])
}

export function nearestPriceIndex(points: RatePoint[], time: number) {
  let low = 0
  let high = points.length - 1
  while (low < high) {
    const mid = (low + high) >>> 1
    if (points[mid]![0] < time) low = mid + 1
    else high = mid
  }
  if (low > 0 && time - points[low - 1]![0] < points[low]![0] - time) return low - 1
  return low
}

export interface MarketOptions {
  initialDays?: number
  refreshMs?: number
}

export function usePkoinMarket({ initialDays = 30, refreshMs }: MarketOptions = {}) {
  const { t } = useI18n()

  const PERIOD_OPTIONS = computed(() => [
    { value: 1, label: t('wallet.period1d') },
    { value: 7, label: t('wallet.period7d') },
    { value: 30, label: t('wallet.period30d') },
    { value: 90, label: t('wallet.period3m') },
    { value: 180, label: t('wallet.period6m') },
    { value: 365, label: t('wallet.period12m') },
  ])

  const periodDays = ref(initialDays)
  const chartDaysLabel = computed<string>(() => {
    const p = periodDays.value
    if (p === 1) return t('wallet.days1')
    if (p <= 31) return t('wallet.daysN', { count: p })
    if (p <= 100) return t('wallet.months3')
    if (p <= 200) return t('wallet.months6')
    return t('wallet.months12')
  })

  function setPeriod(days: number): void {
    periodDays.value = days
  }

  async function fetchFromCoinGecko(days: number): Promise<[number, number][]> {
    const url = `${COINGECKO_API}?vs_currency=usd&days=${days}`
    // appFetch уважает Tor (в Tauri) — прямой fetch раскрывал бы реальный IP и факт
    // «этот IP держит PKOIN-кошелёк» третьей стороне мимо Tor (P1-7).
    const res = await appFetch(url)
    if (!res.ok) throw new UserError(t('wallet.errorCoinGeckoLoad'))
    const data = await res.json()
    const prices = marketPrices(data?.prices)
    if (!prices.length) throw new UserError(t('wallet.errorNoRateData'))
    return prices
  }
  const query = useQuery({
    queryKey: computed(() => ['pkoin-market', periodDays.value] as const),
    queryFn: ({ queryKey }) => fetchFromCoinGecko(queryKey[1]),
    staleTime: refreshMs ?? 60000,
    refetchInterval: refreshMs ?? false,
    refetchOnWindowFocus: !!refreshMs,
    retry: false,
  })
  const error = computed(() =>
    query.isError.value ? userErrorText(query.error.value, t('wallet.errorChartLoad')) : null
  )
  const chartDataRef = computed(() => (error.value ? [] : (query.data.value ?? [])))
  const currentPrice = computed(
    () => chartDataRef.value[chartDataRef.value.length - 1]?.[1] ?? null
  )
  const stats = computed(() => {
    const data = chartDataRef.value
    const end = data[data.length - 1]
    if (!end) return null
    const prices = data.map((x) => x[1])
    const yesterday = end[0] - 86400000
    const change = (i: number) => (end[1] / prices[i]! - 1) * 100
    return {
      period: data.length > 1 ? change(0) : null,
      day:
        data[0]![0] <= yesterday + 3600000 && data.length > 1
          ? change(nearestPriceIndex(data, yesterday))
          : null,
      high: Math.max(...prices),
      low: Math.min(...prices),
    }
  })
  return {
    t,
    PERIOD_OPTIONS,
    periodDays,
    setPeriod,
    chartDaysLabel,
    chartDataRef,
    currentPrice,
    stats,
    loading: query.isFetching,
    error,
    retry: () => query.refetch(),
  }
}

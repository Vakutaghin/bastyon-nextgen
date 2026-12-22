import { useTemplateRef, computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bcp47 } from '@/i18n'
import { formatDateTimeExact } from '@/helpers/common/date-formatter'
import { COUNTRY_POINTS } from '@/services/network-map/data/country-points'
import {
  buildNodeRows,
  countryShares,
  networkTotals,
  versionShares,
  type NodeRow,
} from '@/services/network-map/network-stats'
import { cityOf, useNetworkMapStore } from '@/stores/network-map-store'
import { formatExplorerNumber } from '@/features/explorer/format-explorer'
import type { NodePlace } from '@/features/explorer/network/geo-map'
import { useCountryNames } from '@/features/explorer/network/use-country-names'

export function useNetworkPage() {
  const { t, locale } = useI18n()
  const store = useNetworkMapStore()
  const { countryName } = useCountryNames()

  const topologyRef = useTemplateRef<{ focusNode: (id: string) => void }>('topologyRef')
  const selectedCountry = ref<string | null>(null)
  const selectedIp = ref<string | null>(null)

  const hasMap = computed(() => store.hasMap)
  const rows = computed(() => {
    void store.revision
    return buildNodeRows(store.snapshot)
  })
  const totals = computed(() => networkTotals(store.snapshot, rows.value))
  const countries = computed(() => countryShares(rows.value))
  const versions = computed(() => versionShares(rows.value))
  const highlight = computed(() =>
    selectedCountry.value
      ? new Set(rows.value.filter((r) => r.country === selectedCountry.value).map((r) => r.ip))
      : null
  )
  const countryByIp = computed(() => new Map(rows.value.map((r) => [r.ip, r.country])))
  const countryOf = (ip: string) => countryByIp.value.get(ip)

  /** Место ноды на карте: город по таблице DB-IP, без неё — середина страны. */
  function locateNode(row: NodeRow): NodePlace | null {
    const city = cityOf(row.ip)
    if (city) return { lat: city[0], lon: city[1] }
    const point = row.country ? COUNTRY_POINTS[row.country] : undefined
    return point ? { lat: point[1], lon: point[0] } : null
  }

  const percentFormat = computed(
    () => new Intl.NumberFormat(bcp47(locale.value), { style: 'percent', maximumFractionDigits: 0 })
  )
  // Одна нода из трёхсот — не «0 %»: показываем «<1 %».
  const percent = (share: number) =>
    share > 0 && share < 0.01
      ? `<${percentFormat.value.format(0.01)}`
      : percentFormat.value.format(share)

  /** Тонкие клиенты: приложения онлайн на всех прокси, без повторов одного сервера. */
  const apps = computed(() => {
    void store.revision
    let clients = 0
    let users = 0
    let known = false
    for (const proxy of store.snapshot.proxies) {
      if (!proxy.ok || proxy.sameAs || proxy.clients === undefined) continue
      known = true
      clients += proxy.clients
      users += proxy.users ?? 0
    }
    return known ? { clients, users } : null
  })

  const stats = computed(() => {
    const x = totals.value
    const top = countries.value.known[0]
    return [
      {
        key: 'nodes',
        value: formatExplorerNumber(x.nodes),
        hint: t('explorerNetwork.statsHint.nodes', { n: formatExplorerNumber(x.answered) }),
      },
      {
        key: 'open',
        value: formatExplorerNumber(x.listening),
        hint: t('explorerNetwork.statsHint.open', {
          n: formatExplorerNumber(x.nodes - x.listening),
        }),
      },
      {
        key: 'countries',
        value: formatExplorerNumber(x.countries),
        hint: top
          ? t('explorerNetwork.statsHint.countries', {
              country: countryName(top.key),
              percent: percent(top.share),
            })
          : ' ',
      },
      {
        key: 'synced',
        value: percent(x.syncedShare),
        hint: x.forked
          ? t('explorerNetwork.statsHint.syncedForked', { behind: x.behind, forked: x.forked })
          : t('explorerNetwork.statsHint.synced', { behind: formatExplorerNumber(x.behind) }),
      },
      {
        key: 'version',
        value: x.latest ?? t('explorerPage.em'),
        hint: x.latest
          ? t('explorerNetwork.statsHint.version', { percent: percent(x.latestShare) })
          : ' ',
      },
      {
        key: 'apps',
        value: apps.value ? formatExplorerNumber(apps.value.clients) : t('explorerPage.em'),
        hint: apps.value
          ? t('explorerNetwork.statsHint.apps', { n: formatExplorerNumber(apps.value.users) })
          : ' ',
      },
    ]
  })

  const takenLabel = computed(() =>
    store.snapshot.takenAt ? formatDateTimeExact(Math.floor(store.snapshot.takenAt / 1000)) : ''
  )

  const countriesDateLabel = computed(() =>
    store.countriesDate
      ? new Date(`${store.countriesDate}T00:00:00Z`).toLocaleDateString(bcp47(locale.value))
      : t('explorerPage.em')
  )

  const progressShare = computed(() => {
    const x = store.progress
    if (!x) return 0
    const total = x.asked + x.queued
    return total ? x.asked / total : 0
  })

  // Пауза между обходами: кнопка показывает, сколько ждать.
  const now = ref(Date.now())
  const cooldown = computed(() => store.canCrawlIn(now.value))
  let tick: number | null = null

  function pickNode(ip: string): void {
    selectedIp.value = ip
    topologyRef.value?.focusNode(ip)
  }

  onMounted(() => {
    // Таблица стран — файл самого приложения: сеть не трогаем.
    void store.resolveCountries()
    tick = window.setInterval(() => (now.value = Date.now()), 1000)
  })
  onBeforeUnmount(() => {
    if (tick !== null) window.clearInterval(tick)
  })

  return {
    t,
    store,
    countryName,

    selectedCountry,
    selectedIp,
    hasMap,
    rows,
    totals,
    countries,
    versions,
    highlight,
    countryOf,
    locateNode,
    percent,
    stats,
    takenLabel,
    countriesDateLabel,
    progressShare,
    cooldown,
    pickNode,
  }
}

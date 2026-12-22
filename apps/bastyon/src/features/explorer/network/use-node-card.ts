import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTorStore } from '@/stores/tor-store'
import { formatTimeAgo } from '@/helpers/common/date-formatter'
import { proxyShortName, type TopoNodeSpec } from '@/services/network-map/topology-model'
import { formatExplorerNumber } from '@/features/explorer/format-explorer'
import { useCountryNames } from '@/features/explorer/network/use-country-names'

export function useNodeCard(p: {
  spec: TopoNodeSpec
  tip: number
  /** Карточку закрепили щелчком: появляется крестик. */
  pinned: boolean
  currentProxy: string | null
}) {
  const { t } = useI18n()
  const torStore = useTorStore()
  const { countryLabel } = useCountryNames()

  const row = computed(() => p.spec.row)
  const proxy = computed(() => p.spec.proxies?.find((x) => x.ok) ?? p.spec.proxies?.[0])
  const isCurrent = computed(() => !!p.spec.proxies?.some((x) => x.host === p.currentProxy))
  const neighborsShown = computed(() => (row.value?.degree ?? 0) > 0)

  const title = computed(() => {
    if (p.spec.kind === 'me') return t('explorerNetwork.card.meTitle')
    if (p.spec.kind === 'proxy') {
      return t('explorerNetwork.card.proxyTitle', {
        names: (p.spec.proxies ?? []).map((x) => x.host).join(', '),
      })
    }
    return p.spec.id.startsWith('local@')
      ? t('explorerNetwork.card.localNode', { proxy: shortProxy(p.spec.id.slice(6)) })
      : p.spec.id
  })

  const subtitle = computed(() => {
    if (p.spec.kind !== 'node' || !row.value) return ''
    return row.value.country ? countryLabel(row.value.country) : t('explorerNetwork.countryUnknown')
  })

  const syncLabel = computed(() => {
    const r = row.value
    if (!r) return ''
    if (r.forked) return t('explorerNetwork.sync.forked')
    if (r.sync === 'synced') return t('explorerNetwork.sync.synced')
    if (r.sync === 'behind')
      return t('explorerNetwork.card.behindBy', { n: formatExplorerNumber(r.lag ?? 0) })
    return t('explorerNetwork.sync.unknown')
  })

  const appsLabel = computed(() => {
    const x = proxy.value
    if (!x || x.clients === undefined) return t('explorerPage.em')
    return t('explorerNetwork.card.appsValue', {
      clients: formatExplorerNumber(x.clients),
      users: formatExplorerNumber(x.users ?? 0),
    })
  })

  const torLabel = computed(() =>
    torStore.enabled ? t('explorerNetwork.card.viaTor') : t('explorerNetwork.card.direct')
  )

  function ms(value: number | undefined): string {
    return value !== undefined
      ? t('explorerNetwork.card.msValue', { n: value })
      : t('explorerPage.em')
  }

  function sinceLabel(unix: number): string {
    return formatTimeAgo(unix)
  }

  function shortProxy(host: string): string {
    return proxyShortName(host)
  }

  return {
    t,
    row,
    proxy,
    isCurrent,
    neighborsShown,
    title,
    subtitle,
    syncLabel,
    appsLabel,
    torLabel,
    ms,
    sinceLabel,
    shortProxy,
  }
}

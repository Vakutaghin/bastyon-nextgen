import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import {
  useExplorerPreferredNode,
  type AvailableNode,
} from '@/composables/use-explorer-preferred-node'
import { currentProxy } from '@/helpers/api/node-selector'
import { onRpcTraffic, type RpcTrafficEvent } from '@/helpers/api/rpc-traffic'
import { nodeIp, type NetworkSnapshot } from '@/services/network-map/network-snapshot'
import { useTorStore } from '@/stores/tor-store'
import { formatExplorerNumber } from '@/features/explorer/format-explorer'
import { useCountryNames } from '@/features/explorer/network/use-country-names'

export function useConnection(p: {
  snapshot: NetworkSnapshot
  revision: number
  nodesCount: number
  countryOf: (ip: string) => string | null | undefined
}) {
  const { t } = useI18n()
  const torStore = useTorStore()
  const { countryLabel } = useCountryNames()
  const { preferredNode, availableNodes, setPreferredNode } = useExplorerPreferredNode()

  const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
  const last = ref<RpcTrafficEvent | null>(null)
  const proxyHost = ref(currentProxy()?.host ?? null)

  const lastNode = computed(() =>
    last.value?.node ? nodeIp(last.value.node, last.value.proxy) : null
  )
  const lastNodeCountry = computed(() => {
    const ip = lastNode.value
    const code = ip ? p.countryOf(ip) : null
    return code ? countryLabel(code) : ''
  })

  const proxies = computed(() => {
    void p.revision
    const states = new Map(p.snapshot.proxies.map((x) => [x.host, x]))
    return availableNodes.map(({ host }) => {
      const state = states.get(host)
      if (!state)
        return {
          host,
          ok: false,
          checked: false,
          meta: t('explorerNetwork.connection.notChecked'),
          note: '',
        }
      if (!state.ok)
        return {
          host,
          ok: false,
          checked: true,
          meta: t('explorerNetwork.card.proxyDown'),
          note: '',
        }
      const parts = [
        state.clients !== undefined
          ? t('explorerNetwork.connection.apps', { n: formatExplorerNumber(state.clients) })
          : null,
        state.rps !== undefined ? t('explorerNetwork.card.rpsValue', { n: state.rps }) : null,
        state.latencyMs !== undefined
          ? t('explorerNetwork.card.msValue', { n: state.latencyMs })
          : null,
      ].filter(Boolean)
      const note = state.sameAs
        ? t('explorerNetwork.connection.sameAs', { host: state.sameAs })
        : t('explorerNetwork.card.poolValue', {
            pool: state.pool.length,
            known: state.known ?? '—',
          })
      return { host, ok: true, checked: true, meta: parts.join(' · '), note }
    })
  })

  function isPinned(node: AvailableNode): boolean {
    const pinned = preferredNode.value
    return !!pinned && pinned.host === node.host && pinned.port === node.port
  }

  function pick(node: AvailableNode | null): void {
    setPreferredNode(node ? { host: node.host, port: node.port } : null)
    appToast.success({
      message: node
        ? t('explorerNetwork.pin.toastPinned', { host: node.host })
        : t('explorerNetwork.pin.toastAuto'),
    })
  }

  const syncOnline = () => (online.value = navigator.onLine)
  let stop: (() => void) | null = null
  onMounted(() => {
    window.addEventListener('online', syncOnline)
    window.addEventListener('offline', syncOnline)
    stop = onRpcTraffic((event) => {
      // Вопросы обхода сети — не «ваш» запрос: их ноду назвали, а не выбрал прокси.
      if (!event.ok || event.pinned) return
      last.value = event
      proxyHost.value = currentProxy()?.host ?? event.proxy
    })
  })
  onBeforeUnmount(() => {
    window.removeEventListener('online', syncOnline)
    window.removeEventListener('offline', syncOnline)
    stop?.()
  })

  return {
    t,
    torStore,
    preferredNode,
    availableNodes,
    online,
    last,
    proxyHost,
    lastNode,
    lastNodeCountry,
    proxies,
    isPinned,
    pick,
  }
}

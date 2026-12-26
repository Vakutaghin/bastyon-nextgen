import { computed, ref, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatTimeAgo } from '@/helpers/common/date-formatter'
import { useMeshtasticConnectionStore } from '@/mesh/store/meshtastic-connection-store'
import type { Metric } from '@/mesh/meshtastic/telemetry'
import { neighborGraph } from './neighbor-graph'
import { useMeshAction } from './use-mesh-page'

const units: Record<Metric, string> = {
  battery: '%',
  voltage: 'V',
  load: '%',
  airtime: '%',
  temperature: '°C',
  humidity: '%',
  pressure: 'hPa',
  lux: 'lx',
  wind: 'm/s',
}

export function useMtDiagnostics() {
  const { t } = useI18n()
  const mt = useMeshtasticConnectionStore()
  const act = useMeshAction()
  const now = ref(Math.floor(Date.now() / 1000))
  const clock = setInterval(() => {
    now.value = Math.floor(Date.now() / 1000)
  }, 15000)
  onUnmounted(() => clearInterval(clock))
  const data = computed(() => mt.measurements)
  const target = ref(mt.nodes[0]?.num ?? 0)
  const channels = computed(() => mt.channels.filter((c) => c.kind === 'private'))
  const channel = ref(channels.value[0]?.index ?? -1)
  const minutes = ref(60)
  watch(channels, (list) => {
    if (!list.some((c) => c.index === channel.value)) channel.value = list[0]?.index ?? -1
  })
  watch(
    () => mt.nodes,
    (nodes) => {
      if (!nodes.some((n) => n.num === target.value)) target.value = nodes[0]?.num ?? 0
    }
  )
  const peers = computed(() => mt.nodes.map((n) => ({ num: n.num, label: name(n.num) })))
  const path = computed(() => data.value?.routes.get(target.value))
  const sides = ['forward', 'back'] as const
  const edges = computed(() => {
    const list = (data.value?.edges ?? []).filter(
      (e) => e.to === target.value || e.from === target.value
    )
    const n = mt.nodes.find((n) => n.num === target.value)
    const me = mt.self?.nodeNum
    if (
      n &&
      me &&
      !n.viaMqtt &&
      n.hopsAway === 0 &&
      !list.some((e) => e.from === n.num && e.to === me)
    )
      list.push({ from: n.num, to: me, snr: n.snr, time: n.lastHeard })
    return list
  })
  const graph = computed(() => neighborGraph(target.value, edges.value))
  const points = computed(() => data.value?.points.filter((p) => !p.expire || p.expire > now.value))
  function name(num: number) {
    if (!num || num === 0xffffffff) return '?'
    const id = '!' + num.toString(16).padStart(8, '0')
    const label = mt.session?.nodeName(num)
    return label && label !== id ? label + ' ' + id : id
  }
  function age(ts: number) {
    return ts ? formatTimeAgo(ts, now.value) : '?'
  }
  const metrics = computed(() =>
    [mt.localNode, mt.nodes.find((n) => n.num === target.value)].flatMap((n) => {
      if (!n?.metrics) return []
      const fields = (Object.keys(units) as Metric[]).flatMap((key) => {
        const m = n.metrics?.[key]
        if (!m) return []
        const value =
          key === 'battery' && m.value > 100
            ? t('mesh.mt.device.powered')
            : String(Number(m.value.toFixed(3))) + ' ' + units[key]
        return [{ key, value, age: age(m.time), old: !m.time || now.value - m.time > 3600 }]
      })
      return fields.length ? [{ num: n.num, fields }] : []
    })
  )
  function request(kind: 'trace' | 'history') {
    const s = mt.session
    if (s)
      void act(() =>
        s.requestDiagnostics(
          kind,
          target.value,
          kind === 'history' ? channel.value : undefined,
          kind === 'history' ? minutes.value : undefined
        )
      )
  }
  return {
    t,
    target,
    peers,
    data,
    metrics,
    edges,
    graph,
    channel,
    channels,
    minutes,
    age,
    name,
    points,
    request,
    path,
    sides,
  }
}

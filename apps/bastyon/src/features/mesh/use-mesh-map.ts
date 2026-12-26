import { computed, onMounted, useTemplateRef, onScopeDispose, ref, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { formatTimeAgo } from '@/helpers/common/date-formatter'
import { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { useMeshConnectionStore } from '@/mesh/store/mesh-connection-store'
import { useMeshRoutesStore } from '@/mesh/store/mesh-routes-store'
import { useMeshtasticConnectionStore } from '@/mesh/store/meshtastic-connection-store'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { useMeshOpenChat } from './use-mesh-page'
import { mapCanvas } from './map-canvas'
import { useMapRegion } from './use-map-region'
import {
  geoMessage,
  mapData,
  networks,
  type Network,
  type Point,
  type Recipient,
} from './map-points'

export function useMeshMap(owner: string) {
  const { t } = useI18n()
  const auth = useAuthStore(),
    mt = useMeshtasticConnectionStore(),
    mc = useMeshConnectionStore()
  const rns = useReticulumStore(),
    chat = useMeshChatStore(),
    routes = useMeshRoutesStore()
  const { openDialog } = useMeshOpenChat()
  const now = ref(Math.floor(Date.now() / 1000))
  const tick = setInterval(() => (now.value = Math.floor(Date.now() / 1000)), 30000)
  const filters = ref<Network[]>([...networks])
  const available = computed(() =>
    mapData(
      owner === auth.address ? owner : '',
      mt,
      mc,
      rns,
      (dest) => routes.acceptsLxmf(dest, true),
      now.value
    )
  )
  const points = computed(() =>
    available.value.points.filter((p) => filters.value.includes(p.network))
  )
  const targets = computed(() =>
    [...available.value.recipients.values()].filter((p) => p.network !== 'meshtastic' || !!p.key)
  )
  const picked = ref('')
  const selected = computed(() => points.value.find((p) => p.id === picked.value))
  const peer = computed(() => available.value.recipients.get(selected.value?.recipient ?? ''))
  const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
  const offline = useMapRegion(owner)
  let map: ReturnType<typeof mapCanvas> | undefined,
    disposed = false
  onMounted(() => {
    map = mapCanvas(canvas.value!, (id) => {
      picked.value = id
    })
    watchEffect(() => map?.update(points.value, selected.value?.id ?? '', offline.region.value))
  })
  onScopeDispose(() => {
    disposed = true
    clearInterval(tick)
    map?.destroy()
  })
  function focus(p: Point) {
    picked.value = p.id
    map?.focus(p)
  }
  function label(net: Network) {
    return net === 'lxmf' ? 'LXMF' : t('mesh.networks.' + net)
  }
  function age(p: Point) {
    if (!p.time || p.time > now.value + 300) return t('mesh.map.unknown')
    const time = formatTimeAgo(p.time, now.value)
    return now.value - p.time > 86400 ? t('mesh.map.old', { time }) : time
  }
  function accuracy(p: Point) {
    if (p.accuracy !== undefined) return t('mesh.map.meters', { n: p.accuracy })
    if (p.bits && p.bits <= 32) return t('mesh.map.bits', { n: p.bits })
    return t('mesh.map.unknown')
  }
  const lat = ref(''),
    lon = ref(''),
    digits = ref(0),
    dest = ref(''),
    sending = ref(false),
    notice = ref('')
  const preview = computed(() => geoMessage(lat.value, lon.value, digits.value))
  const recipient = computed(() => targets.value.find((p) => p.id === dest.value))
  watch([dest, lat, lon, digits], () => (notice.value = ''), { flush: 'sync' })
  watch(recipient, (p) => {
    if (!p) dest.value = ''
  })
  function valid(p: Recipient) {
    return (
      !disposed && owner === auth.address && available.value.recipients.get(p.id)?.name === p.name
    )
  }
  async function dialog(p: Recipient) {
    if (!valid(p)) return
    if (p.network === 'lxmf' && rns.address)
      return chat.ensureLxmfDialog(rns.address, p.address, p.name)
    if (p.network === 'meshtastic' && mt.self)
      return chat.ensureMeshtasticDirectDialog(mt.self.nodeNum, {
        num: parseInt(p.address, 16),
        name: p.name,
      })
    const contact = mc.contacts.find((c) => c.publicKey === p.address)
    if (p.network === 'meshcore' && contact && mc.self)
      return chat.ensureDirectDialog(mc.self.publicKey, contact)
  }
  async function write(p: Recipient) {
    try {
      const id = await dialog(p)
      if (id && valid(p)) await openDialog(id)
    } catch {
      notice.value = 'failed'
    }
  }
  async function send() {
    const target = recipient.value,
      text = preview.value
    if (sending.value || !target || !text || !valid(target)) return
    sending.value = true
    notice.value = ''
    try {
      const id = await dialog(target)
      if (
        !id ||
        !valid(target) ||
        target.id !== dest.value ||
        preview.value !== text ||
        !chat.canSend(id) ||
        !(await chat.send(id, text)).ok
      ) {
        notice.value = 'failed'
        return
      }
      lat.value = lon.value = dest.value = ''
      digits.value = 0
      notice.value = 'queued'
    } catch {
      notice.value = 'failed'
    } finally {
      sending.value = false
    }
  }
  return {
    t,
    networks,
    filters,
    points,
    targets,
    focus,
    label,
    selected,
    peer,
    write,
    age,
    accuracy,
    overview: () => map?.overview(),
    scale: (k: number) => map?.zoomBy(k),
    ...offline,
    send,
    preview,
    recipient,
    lat,
    lon,
    digits,
    dest,
    sending,
    notice,
  }
}

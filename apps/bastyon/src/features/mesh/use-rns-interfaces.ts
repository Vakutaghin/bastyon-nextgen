/** Интерфейсы Reticulum: хабы сообщества по TCP, локальная сеть, RNode по USB. */
import { useTorStore } from '@/stores/tor-store'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { listSerialPorts } from '@/mesh/radio/platform'
import { isRnodeSupported } from '@/mesh/reticulum/rns-api'
import type { SerialPortInfo } from '@/mesh/radio/types'
import type { RnsInterface } from '@/mesh/reticulum/rns-api'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { portTitle, useMeshAction } from './use-mesh-page'

export function useRnsInterfaces() {
  const { t } = useI18n()
  const rns = useReticulumStore()
  const { config } = storeToRefs(rns)
  const act = useMeshAction()

  const list = computed(() => config.value.interfaces)
  const hasLan = computed(() => list.value.some((i) => i.kind === 'auto'))

  function title(i: RnsInterface): string {
    if (i.kind === 'tcp') return `${i.host}:${i.port}`
    if (i.kind === 'auto') return t('mesh.rns.ifaces.lan')
    return `RNode · ${i.port}`
  }

  function meta(i: RnsInterface): string {
    if (i.kind !== 'rnode') {
      if (useTorStore().wantsTor) return t('mesh.blockedTor')
      if (rns.status === 'running' && rns.startedWithTor) return t('mesh.restartTor')
    }
    if (i.kind === 'tcp') return t('mesh.rns.ifaces.hubKind')
    if (i.kind === 'auto') return t('mesh.rns.ifaces.lanKind')
    return `${(i.frequency / 1e6).toFixed(3)} MHz · ${i.bandwidth / 1000} kHz · SF${i.spreadingFactor} · CR${i.codingRate} · ${i.txPower} dBm`
  }

  async function save(next: RnsInterface[]): Promise<void> {
    await act(() => rns.updateConfig({ interfaces: next }))
  }

  async function remove(index: number): Promise<void> {
    await save(list.value.filter((_, i) => i !== index))
  }

  async function toggleLan(): Promise<void> {
    await save(
      hasLan.value
        ? list.value.filter((i) => i.kind !== 'auto')
        : [...list.value, { kind: 'auto' as const }]
    )
  }

  // Хаб сообщества
  const host = ref('')
  const port = ref('4242')
  const hubValid = computed(() => {
    const p = Number(port.value)
    return host.value.trim().length > 0 && Number.isInteger(p) && p > 0 && p < 65536
  })

  async function addHub(): Promise<void> {
    if (!hubValid.value) return
    await save([...list.value, { kind: 'tcp', host: host.value.trim(), port: Number(port.value) }])
    host.value = ''
  }

  /** На Windows RNode по USB нет — только хабы и локальная сеть. */
  const rnodeSupported = isRnodeSupported()

  // RNode: значения по умолчанию — частая настройка сообществ в 868 МГц.
  const ports = ref<SerialPortInfo[]>([])
  const rnodePort = ref('')
  const frequency = ref('869.525')
  const bandwidth = ref('125')
  const sf = ref('8')
  const cr = ref('5')
  const txPower = ref('14')

  async function loadPorts(): Promise<void> {
    try {
      ports.value = await listSerialPorts()
    } catch {
      ports.value = []
    }
  }

  const rnodeValid = computed(() => {
    const f = Number(frequency.value)
    const bw = Number(bandwidth.value)
    const s = Number(sf.value)
    const c = Number(cr.value)
    const tx = Number(txPower.value)
    return (
      rnodePort.value !== '' &&
      f > 100 &&
      f < 3000 &&
      bw > 0 &&
      s >= 5 &&
      s <= 12 &&
      c >= 5 &&
      c <= 8 &&
      Number.isInteger(tx) &&
      tx >= 0 &&
      tx <= 30
    )
  })

  async function addRnode(): Promise<void> {
    if (!rnodeValid.value) return
    await save([
      ...list.value,
      {
        kind: 'rnode',
        port: rnodePort.value,
        frequency: Math.round(Number(frequency.value) * 1e6),
        bandwidth: Math.round(Number(bandwidth.value) * 1000),
        spreadingFactor: Number(sf.value),
        codingRate: Number(cr.value),
        txPower: Number(txPower.value),
      },
    ])
  }
  return {
    portTitle,
    t,
    list,
    hasLan,
    title,
    meta,
    remove,
    toggleLan,
    host,
    port,
    hubValid,
    addHub,
    rnodeSupported,
    ports,
    rnodePort,
    frequency,
    bandwidth,
    sf,
    cr,
    txPower,
    loadPorts,
    rnodeValid,
    addRnode,
  }
}

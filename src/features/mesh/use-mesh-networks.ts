/**
 * Mesh-сети: переписка через LoRa-радио без интернета. Здесь радио
 * подключают и смотрят, кто рядом; сама переписка — в мессенджере, рядом
 * с обычными диалогами. Радио двух сетей (Meshtastic и MeshCore) можно
 * держать подключёнными одновременно — у каждой своя вкладка.
 */
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { meshNotificationsDenied } from '@/mesh/radio/notification-state'
import { radioAvailability } from '@/mesh/radio/open-link'
import { useMeshConnectionStore } from '@/mesh/store/mesh-connection-store'
import { useMeshtasticConnectionStore } from '@/mesh/store/meshtastic-connection-store'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { useMeshModuleStore } from '@/stores/mesh-module-store'

export function useMeshNetworks() {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const mt = useMeshtasticConnectionStore()
  const mc = useMeshConnectionStore()
  const rns = useReticulumStore()
  const meshModule = useMeshModuleStore()

  /** Вкладки: радио-сети и Reticulum (он — только там, где есть свой узел). */
  type Tab = 'meshtastic' | 'meshcore' | 'reticulum'
  const availability = radioAvailability()

  /** Вкладка — из адреса (`?net=meshcore`); без неё — та сеть, где радио уже на связи. */
  const network = computed<Tab>(() => {
    const q = route.query.net
    if (q === 'meshcore' || q === 'meshtastic') return q
    if (q === 'reticulum' && rns.available) return q
    return mc.status !== 'idle' && mt.status === 'idle' ? 'meshcore' : 'meshtastic'
  })

  function select(next: Tab): void {
    if (next !== network.value) void router.replace({ query: { ...route.query, net: next } })
  }

  const networks = computed(() => [
    { id: 'meshtastic' as const, label: t('mesh.networks.meshtastic'), status: mt.status },
    { id: 'meshcore' as const, label: t('mesh.networks.meshcore'), status: mc.status },
    ...(rns.available
      ? [
          {
            id: 'reticulum' as const,
            label: t('mesh.networks.reticulum'),
            status:
              rns.status === 'running'
                ? 'connected'
                : rns.status === 'idle'
                  ? 'idle'
                  : 'connecting',
          },
        ]
      : []),
  ])

  const selected = computed(() => (network.value === 'meshtastic' ? mt : mc))
  const savedRadio = computed(() =>
    network.value !== 'reticulum' &&
    selected.value.lastDevice &&
    (status.value === 'connected' || (status.value === 'idle' && selected.value.autoConnect))
      ? selected.value.lastDevice
      : null
  )
  const autoConnect = computed({
    get: () => selected.value.autoConnect,
    set: (enabled: boolean) => {
      selected.value.autoConnect = enabled
    },
  })

  const status = computed(() => {
    if (network.value === 'reticulum') {
      return rns.status === 'running' ? 'connected' : rns.status === 'idle' ? 'idle' : 'connecting'
    }
    return network.value === 'meshtastic' ? mt.status : mc.status
  })

  const statusText = computed<string>(() => {
    if (network.value === 'reticulum') return t(`mesh.rns.status.${rns.status}`)
    const store = network.value === 'meshtastic' ? mt : mc
    if (network.value === 'meshtastic' && mt.rebooting && mt.status !== 'connected') {
      return t('mesh.mt.device.rebooting')
    }
    const text = t(`mesh.status.${store.status}`)
    return store.status === 'connected' && store.label ? `${text} · ${store.label}` : text
  })

  onMounted(() => {
    mt.refreshLastDevice()
    mc.refreshLastDevice()
    rns.ensureConfig()
  })
  return {
    t,
    mt,
    mc,
    rns,
    savedRadio,
    autoConnect,
    meshNotificationsDenied,
    meshModule,
    availability,
    network,
    select,
    networks,
    status,
    statusText,
  }
}

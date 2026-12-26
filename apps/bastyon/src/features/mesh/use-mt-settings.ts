import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMeshtasticConnectionStore } from '@/mesh/store/meshtastic-connection-store'
import type { SettingChange } from '@/mesh/meshtastic/settings'
import { useMeshAction } from './use-mesh-page'

export function useMtSettings() {
  const { t } = useI18n()
  const mt = useMeshtasticConnectionStore()
  const act = useMeshAction()
  const section = ref('hops')
  const modern = computed(() => {
    const [major, minor] = (mt.metadata?.firmwareVersion ?? '').split('.').map(Number)
    return Number(major) > 2 || (major === 2 && Number(minor) >= 7)
  })
  const roles = computed(() => [
    'CLIENT',
    'CLIENT_MUTE',
    'ROUTER',
    'ROUTER_CLIENT',
    'REPEATER',
    'TRACKER',
    'SENSOR',
    'TAK',
    'CLIENT_HIDDEN',
    'LOST_AND_FOUND',
    'TAK_TRACKER',
    'ROUTER_LATE',
    ...(modern.value ? ['CLIENT_BASE'] : []),
  ])
  const fields = computed(() => {
    const s = mt.settings
    return Object.entries({
      hops: mt.lora,
      role: s.role,
      precision: mt.channels.length || undefined,
      pin: mt.metadata?.hasBluetooth ? s.pinMode : undefined,
      telemetry: s.telemetry,
      saving: s.saving,
      wifi: mt.metadata?.hasWifi ? s.wifi : undefined,
    })
      .filter(([, value]) => value != null)
      .map(([key]) => key)
  })
  const busy = ref(false)
  const channel = ref(0)
  const selected = computed(() => mt.channels.find((c) => c.index === channel.value))
  const form = ref(values())
  function values() {
    const s = mt.settings
    return {
      hops: mt.lora?.hopLimit ?? 3,
      role: s.role ?? 0,
      saving: s.saving ?? false,
      precision: selected.value?.positionPrecision ?? 0,
      pin: '',
      wifi: s.wifi?.enabled ?? false,
      ssid: s.wifi?.ssid ?? '',
      password: '',
      enabled: s.telemetry?.enabled ?? false,
      seconds: s.telemetry?.seconds ?? 0,
      environment: s.telemetry?.environment ?? false,
      environmentSeconds: s.telemetry?.environmentSeconds ?? 0,
    }
  }
  watch(
    fields,
    (f) => {
      if (!f.includes(section.value)) section.value = f[0] ?? ''
    },
    { immediate: true }
  )
  watch([section, selected, () => mt.settings, () => mt.lora], () => {
    form.value = values()
  })
  async function save() {
    const s = mt.session
    if (busy.value || !s) return
    const v = form.value
    busy.value = true
    try {
      await act(async () => {
        const kind = section.value
        if (kind === 'hops') return s.setLoRa({ hopLimit: v.hops })
        if (kind === 'precision') return s.setPrecision(channel.value, v.precision)
        let change: SettingChange
        switch (kind) {
          case 'wifi':
            change = { kind: 'network', enabled: v.wifi, ssid: v.ssid, password: v.password }
            break
          case 'pin':
            change = { kind: 'bluetooth', pin: v.pin }
            break
          case 'saving':
            change = { kind: 'power', saving: v.saving }
            break
          case 'role':
            change = { kind: 'device', role: v.role }
            break
          case 'telemetry':
            change = {
              kind,
              enabled: v.enabled,
              seconds: v.seconds,
              environment: v.environment,
              environmentSeconds: v.environmentSeconds,
            }
            break
          default:
            throw new Error()
        }
        await s.setSection(change)
      }, t('mesh.mt.tools.saved'))
    } finally {
      v.password = ''
      v.pin = ''
      busy.value = false
    }
  }
  return { mt, t, modern, fields, section, roles, busy, channel, form, save }
}

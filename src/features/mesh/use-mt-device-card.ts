/** Своё радио Meshtastic: сведения, регион и пресет, имя узла. */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { utf8Length } from '@/mesh/bytes'
import {
  MAX_LONG_NAME_BYTES,
  MAX_SHORT_NAME_BYTES,
  MODEM_PRESETS,
  presetName,
  REGION_CHOICES,
} from '@/mesh/meshtastic/constants'
import { useMeshtasticConnectionStore } from '@/mesh/store/meshtastic-connection-store'
import { useCopy, useMeshAction } from './use-mesh-page'

export function useMtDeviceCard() {
  const { t, te } = useI18n()
  const connection = useMeshtasticConnectionStore()
  const { self, metadata, lora, battery, label, target, regionUnset, notice } =
    storeToRefs(connection)
  const act = useMeshAction()
  const copy = useCopy()

  const transportText = computed<string>(() => {
    const kind = target.value?.transport
    if (kind === 'ble') return t('mesh.connect.bluetooth')
    if (kind === 'tcp') return t('mesh.connect.wifi')
    return t('mesh.connect.usb')
  })

  function regionLabel(id: string): string {
    const key = `mesh.mt.region.names.${id}`
    return te(key) ? t(key) : id
  }

  const regions = computed(() =>
    REGION_CHOICES.map((r) => ({ code: r.code, label: regionLabel(r.id) }))
  )

  const radioText = computed<string>(() => {
    const l = lora.value
    if (!l) return '—'
    const region = REGION_CHOICES.find((r) => r.code === l.region)
    const regionText =
      l.region === 0 ? t('mesh.mt.region.unset') : regionLabel(region?.id ?? String(l.region))
    return `${regionText} · ${l.usePreset ? presetName(l.modemPreset) : 'Custom'}`
  })

  const batteryText = computed<string>(() => {
    const level = battery.value?.level
    if (level === null || level === undefined) return ''
    // 101 — прошивка так сообщает о питании от сети.
    return level > 100 ? t('mesh.mt.device.powered') : `${level}%`
  })

  const region = ref(lora.value?.region ?? 0)
  const preset = ref(lora.value?.modemPreset ?? 0)
  watch(lora, (l) => {
    region.value = l?.region ?? 0
    preset.value = l?.modemPreset ?? 0
  })
  const radioChanged = computed(
    () =>
      region.value !== 0 &&
      (region.value !== lora.value?.region || preset.value !== lora.value?.modemPreset)
  )
  const applying = ref(false)

  async function applyRadio(): Promise<void> {
    if (!radioChanged.value) return
    applying.value = true
    try {
      await act(
        () => connection.setRadio({ region: region.value, modemPreset: preset.value }),
        t('mesh.mt.device.applied')
      )
    } finally {
      applying.value = false
    }
  }

  const longName = ref(self.value?.longName ?? '')
  const shortName = ref(self.value?.shortName ?? '')
  watch(self, (s) => {
    longName.value = s?.longName ?? ''
    shortName.value = s?.shortName ?? ''
  })
  const nameChanged = computed(() => {
    const l = longName.value.trim()
    const s = shortName.value.trim()
    if (!l || !s) return false
    if (utf8Length(l) > MAX_LONG_NAME_BYTES || utf8Length(s) > MAX_SHORT_NAME_BYTES) return false
    return l !== self.value?.longName || s !== self.value?.shortName
  })

  async function saveName(): Promise<void> {
    if (!nameChanged.value) return
    await act(
      () => connection.rename(longName.value.trim(), shortName.value.trim()),
      t('mesh.device.renamed')
    )
  }

  async function disconnect(): Promise<void> {
    await connection.disconnect()
  }

  function dismissNotice(): void {
    connection.dismissNotice()
  }
  return {
    MODEM_PRESETS,
    t,
    self,
    metadata,
    label,
    regionUnset,
    notice,
    copy,
    transportText,
    regions,
    radioText,
    batteryText,
    region,
    preset,
    radioChanged,
    applying,
    applyRadio,
    longName,
    shortName,
    nameChanged,
    saveName,
    disconnect,
    dismissNotice,
  }
}

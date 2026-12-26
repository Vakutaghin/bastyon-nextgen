import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMeshConnectionStore } from '@/mesh/store/mesh-connection-store'
import { editable, presets, settingsFrames, settingsOf } from '@/mesh/meshcore/settings'

export function useMcSettings() {
  const { t } = useI18n()
  const mc = useMeshConnectionStore()
  const draft = ref(settingsOf(mc.self!))
  const saving = ref(false)
  const notice = ref('')
  const preset = ref('')
  const enabled = computed(() => editable(mc.device))
  const changes = computed(() => mc.self && settingsFrames(mc.self, mc.device, draft.value))
  const fields = [
    ['radioFreq', 'MHz', 150, 2500, 0.001],
    ['radioBw', 'BW (kHz)', 7, 500, 0.001],
    ['radioSf', 'SF', 5, 12, 1],
    ['radioCr', 'CR', 5, 8, 1],
    ['txPower', 'TX (dBm)', -9, mc.self!.maxTxPower, 1],
  ] as const
  function reset() {
    if (mc.self) draft.value = settingsOf(mc.self)
    notice.value = ''
    preset.value = ''
  }
  watch(() => mc.session, reset)
  function apply() {
    const p = presets.find(([id]) => id === preset.value)
    if (!p) return
    const [, radioFreq, radioBw, radioSf, radioCr] = p
    Object.assign(draft.value, { radioFreq, radioBw, radioSf, radioCr })
  }
  async function save() {
    if (!changes.value?.length || saving.value) return
    saving.value = true
    try {
      await mc.configure({ ...draft.value })
      reset()
      notice.value = t('mesh.mt.tools.saved')
    } catch {
      reset()
      notice.value = t('mesh.mc.partial')
    } finally {
      saving.value = false
    }
  }
  return {
    t,
    mc,
    draft,
    saving,
    notice,
    preset,
    presets,
    changes,
    fields,
    enabled,
    apply,
    reset,
    save,
  }
}

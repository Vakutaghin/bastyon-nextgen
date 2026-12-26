import { ref } from 'vue'
import { meshBackgroundService, radioPlatform } from '@/mesh/radio/platform'

// One device setting for both designs and all networks. Android owns the
// persisted value so a connection may start before the settings page opens.
export function useMeshBackground() {
  const backgroundEnabled = ref<boolean | null>(null)
  const backgroundBusy = ref(false)
  const backgroundError = ref(false)

  async function updateBackground(enabled?: boolean) {
    if (backgroundBusy.value || radioPlatform() !== 'android') return
    backgroundBusy.value = true
    backgroundError.value = false
    try {
      backgroundEnabled.value = await meshBackgroundService(enabled)
    } catch {
      backgroundError.value = true
    } finally {
      backgroundBusy.value = false
    }
  }
  void updateBackground()
  return { backgroundEnabled, backgroundBusy, backgroundError, updateBackground }
}

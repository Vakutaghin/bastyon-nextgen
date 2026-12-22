import { computed } from 'vue'

import { isTorMediaPolicyApplied } from '@/helpers/tor/tor-media-policy'
import { useTorStore } from '@/stores/tor-store'

export function useTorMedia() {
  let store: ReturnType<typeof useTorStore> | null = null
  try {
    store = useTorStore()
  } catch {
    store = null
  }
  const mediaBlocked = computed<boolean>(() => !!store?.mediaBypassesTor)
  // Только для <img> и poster. Видео, фреймы и прямые запросы остаются под mediaBlocked.
  const imageBlocked = computed(
    () => mediaBlocked.value && !(store?.isReady && !store.builtin && isTorMediaPolicyApplied())
  )
  return {
    mediaBlocked,
    imageBlocked,
    wantsTor: computed(() => !!store?.wantsTor),
    windowBlocked: computed(() => !!store?.windowBlocked),
  }
}

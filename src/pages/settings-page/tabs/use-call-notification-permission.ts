import { onMounted, onUnmounted, ref } from 'vue'
import { androidCalls, hasAndroidCalls } from '@/b-components/messenger/services/audio-call/android'
import { isTauri } from '@/b-components/video-uploader/utils/environment'

export async function notificationWarning() {
  if (hasAndroidCalls()) {
    try {
      return (await androidCalls.incomingPermission()).enabled ? null : 'androidBlocked'
    } catch {
      return 'permissionUnknown'
    }
  }
  if (isTauri()) return null
  if (typeof Notification === 'undefined') return 'noNotifications'
  return Notification.permission === 'granted' ? null : 'browserBlocked'
}

// The preference belongs to the account. OS permissions belong to this device.
export function useCallNotificationPermission() {
  const warning = ref<Awaited<ReturnType<typeof notificationWarning>>>(null)
  let revision = 0
  const refresh = async () => {
    const seq = ++revision
    const next = await notificationWarning()
    if (seq === revision) warning.value = next
  }
  onMounted(() => {
    void refresh()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
  })
  onUnmounted(() => {
    revision++
    window.removeEventListener('focus', refresh)
    document.removeEventListener('visibilitychange', refresh)
  })
  return { warning, refresh }
}

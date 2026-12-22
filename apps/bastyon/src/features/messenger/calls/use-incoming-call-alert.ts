import { watch, type Ref } from 'vue'
import { androidCalls, hasAndroidCalls } from '@/features/messenger/services/audio-call/android'
import { APP_ICON, APP_NAME } from '@/config/app-name'
import { t } from '@/i18n'
import { isTauri } from '@/helpers/common/runtime-environment'
import { useNotificationSettingsStore } from '@/stores/notification-settings-store'

/** A generic alert can appear on the lock screen. Opening it never answers the call. */
export function useIncomingCallAlert(ringing: Ref<string | null>, expiresAt: () => number) {
  const settings = useNotificationSettingsStore()
  watch(
    () => settings.browserNotif && ringing.value,
    (id, _, cleanup) => {
      if (!id) return
      if (hasAndroidCalls()) {
        void androidCalls.setRinging({ expiresAt: expiresAt() }).catch(() => {})
        cleanup(() => void androidCalls.setRinging({ expiresAt: 0 }).catch(() => {}))
        return
      }
      const desktop = isTauri()
      let notification: Notification | undefined
      let attention = false
      let disposed = false
      const setAttention = (value: boolean) => {
        if (attention === value) return
        attention = value
        void import('@tauri-apps/api/window')
          .then(({ getCurrentWindow, UserAttentionType }) => {
            if (value && (!attention || disposed)) return
            return getCurrentWindow().requestUserAttention(
              value ? UserAttentionType.Informational : null
            )
          })
          .catch(() => {})
      }
      const update = () => {
        if (desktop) {
          setAttention(document.hidden || !document.hasFocus())
          return
        }
        if (!document.hidden) {
          notification?.close()
          notification = undefined
        } else if (
          !notification &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          try {
            notification = new Notification(APP_NAME, {
              body: t('messenger.calls.incoming'),
              tag: 'bastyon-incoming-call',
              icon: APP_ICON,
              silent: true,
            })
            notification.onclick = () => window.focus()
          } catch {
            // Some mobile browsers only support service-worker notifications.
          }
        }
      }
      document.addEventListener('visibilitychange', update)
      window.addEventListener('focus', update)
      window.addEventListener('blur', update)
      update()
      cleanup(() => {
        disposed = true
        document.removeEventListener('visibilitychange', update)
        window.removeEventListener('focus', update)
        window.removeEventListener('blur', update)
        if (notification) {
          notification.onclick = null
          notification.close()
        }
        setAttention(false)
      })
    },
    { immediate: true }
  )
}

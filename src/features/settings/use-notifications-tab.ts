import { useCallNotificationPermission } from './use-call-notification-permission'
import { useI18n } from 'vue-i18n'
import { useNotificationSettingsStore } from '@/stores'
import {
  NOTIFICATION_FILTER_LABEL_KEYS,
  type NotificationFilterKey,
} from '@/stores/notification-settings-store'
import { ensureBrowserNotifPermission } from '@/composables/use-browser-notifications'
import { hasAndroidCalls } from '@/features/messenger/services/audio-call/android'
import { ensureAppBadgePermission } from '@/services/app-badge'
export function useNotificationsTab() {
  const NOTIFICATION_KEYS: NotificationFilterKey[] = [
    'sound',
    'browserNotif',
    'appBadge',
    'win',
    'transactions',
    'upvotes',
    'downvotes',
    'comments',
    'answers',
    'followers',
    'commentScore',
  ]

  const notificationSettings = useNotificationSettingsStore()
  const { t } = useI18n()
  const { warning, refresh } = useCallNotificationPermission()

  function labelKey(key: NotificationFilterKey) {
    return key === 'browserNotif' && hasAndroidCalls()
      ? 'messenger.calls.incomingNotifications'
      : NOTIFICATION_FILTER_LABEL_KEYS[key]
  }

  async function onChange(key: NotificationFilterKey, checked: boolean): Promise<void> {
    const saved = notificationSettings.setFilter(key, checked)
    if (key === 'browserNotif' && checked) {
      if (hasAndroidCalls()) await ensureAppBadgePermission(true)
      else await ensureBrowserNotifPermission()
      await refresh()
    }
    // На Android число на значке держится на уведомлении — нужно разрешение.
    if (key === 'appBadge' && checked) {
      await ensureAppBadgePermission(true)
      await refresh()
    }
    await saved
  }
  return { NOTIFICATION_KEYS, notificationSettings, t, warning, labelKey, onChange }
}

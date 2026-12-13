<template>
  <SC_SettingsSectionTitle
    >{{ t('settings.notifications.title') }} <HelpLink topic="notifications"
  /></SC_SettingsSectionTitle>
  <SC_NotificationsList>
    <SC_NotificationsRow v-for="key in NOTIFICATION_KEYS" :key="key">
      <SC_NotificationsRowLabel
        >{{ t(labelKey(key)) }}
        <small
          v-if="key === 'browserNotif' && notificationSettings.browserNotif && warning"
          role="status"
          >{{ t('messenger.calls.' + warning) }}</small
        >
      </SC_NotificationsRowLabel>
      <Switch
        :aria-label="t(labelKey(key))"
        :checked="notificationSettings.getFilter(key)"
        @change="(checked: boolean) => onChange(key, checked)"
      />
    </SC_NotificationsRow>
  </SC_NotificationsList>
</template>

<script setup lang="ts">
import { useCallNotificationPermission } from './use-call-notification-permission'
import Switch from '@/components/switch'
import { useI18n } from 'vue-i18n'
import { useNotificationSettingsStore } from '@/stores'
import {
  NOTIFICATION_FILTER_LABEL_KEYS,
  type NotificationFilterKey,
} from '@/stores/notification-settings-store'
import { ensureBrowserNotifPermission } from '@/composables/use-browser-notifications'
import { hasAndroidCalls } from '@/b-components/messenger/services/audio-call/android'
import { ensureAppBadgePermission } from '@/services/app-badge'
import {
  SC_SettingsSectionTitle,
  SC_NotificationsList,
  SC_NotificationsRow,
  SC_NotificationsRowLabel,
} from '../settings-page.styled'
import HelpLink from '@/b-components/help/help-link.vue'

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
</script>

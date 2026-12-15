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
import Switch from '@/components/switch'
import {
  SC_SettingsSectionTitle,
  SC_NotificationsList,
  SC_NotificationsRow,
  SC_NotificationsRowLabel,
} from '../settings-page.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useNotificationsTab } from '@/features/settings/use-notifications-tab'
const { NOTIFICATION_KEYS, notificationSettings, t, warning, labelKey, onChange } =
  useNotificationsTab()
</script>

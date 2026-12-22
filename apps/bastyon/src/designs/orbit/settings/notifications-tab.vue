<script setup lang="ts">
import OrbitSwitch from '../controls/orbit-switch.vue'

import HelpLink from '../help/topic-link.vue'
import { useNotificationsTab } from '@/features/settings/use-notifications-tab'
const { NOTIFICATION_KEYS, notificationSettings, t, warning, labelKey, onChange } =
  useNotificationsTab()
</script>

<template>
  <h2>{{ t('settings.notifications.title') }} <HelpLink topic="notifications" /></h2>
  <section class="card">
    <OrbitSwitch
      v-for="key in NOTIFICATION_KEYS"
      :key="key"
      :data-testid="'notify-' + key"
      :label="t(labelKey(key))"
      :description="
        key === 'browserNotif' && notificationSettings.browserNotif && warning
          ? t('messenger.calls.' + warning)
          : undefined
      "
      :model-value="notificationSettings.getFilter(key)"
      @update:model-value="onChange(key, $event)"
    />
  </section>
</template>

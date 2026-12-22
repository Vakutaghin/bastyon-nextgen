<template>
  <SC_SettingsSectionTitle
    >{{ t('settings.tabs.whatsNew') }} <HelpLink topic="updates"
  /></SC_SettingsSectionTitle>
  <SC_AppVersion>
    <SC_AppVersionText>
      {{ t('settings.about.version', { version: appVersion }) }}
      <small>{{ platformLabel }} · {{ updateStatus }}</small>
    </SC_AppVersionText>
    <SC_UpdateButton type="button" :disabled="checking" @click="void check()">
      {{ t('update.checkNow') }}
    </SC_UpdateButton>
  </SC_AppVersion>
  <ChangelogView :show-language-switcher="false" />
</template>

<script setup lang="ts">
import ChangelogView from '@/b-components/changelog/changelog-view.vue'
import { SC_SettingsSectionTitle } from '../settings-page.styled'
import { SC_AppVersion, SC_AppVersionText, SC_UpdateButton } from './whats-new-tab.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useWhatsNewTab } from '@/features/settings/use-whats-new-tab'
const { t, appVersion, platformLabel, checking, check, updateStatus } = useWhatsNewTab()
</script>

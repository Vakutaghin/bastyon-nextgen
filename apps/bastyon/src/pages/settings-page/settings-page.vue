<template>
  <SC_SettingsWork>
    <SC_SettingsPage>
      <h1 class="visually-hidden">{{ t('settings.title') }}</h1>
      <SC_SettingsContentWrapper>
        <SC_SettingsSidebar ref="sidebarRef">
          <SC_SettingsSidebarItem
            v-for="tab in SETTINGS_TABS"
            :key="tab.key"
            :active="activeTab === tab.key"
            :data-tab="tab.key"
            :aria-current="activeTab === tab.key ? 'page' : undefined"
            type="button"
            @click="selectTab(tab.key)"
          >
            {{ t(tab.labelKey) }}
          </SC_SettingsSidebarItem>
        </SC_SettingsSidebar>

        <SC_SettingsMain>
          <GeneralTab v-if="activeTab === 'general'" />
          <LayoutTab v-else-if="activeTab === 'layout'" />
          <WhatsNewTab v-else-if="activeTab === 'whatsNew'" />
          <NotificationsTab v-else-if="activeTab === 'notifications'" />
          <ChatsTab v-else-if="activeTab === 'chats'" />
          <PrivateKeyTab v-else-if="activeTab === 'privateKey'" />
          <BlacklistTab v-else-if="activeTab === 'blacklist'" />
          <AppPermissionsTab v-else-if="activeTab === 'appPermissions'" />
          <SystemTab v-else-if="activeTab === 'system'" />
          <ModulesTab v-else-if="activeTab === 'modules'" />
        </SC_SettingsMain>
      </SC_SettingsContentWrapper>
    </SC_SettingsPage>
  </SC_SettingsWork>
</template>

<script setup lang="ts">
import GeneralTab from './tabs/general-tab.vue'
import LayoutTab from './tabs/layout-tab.vue'
import NotificationsTab from './tabs/notifications-tab.vue'
import ChatsTab from './tabs/chats-tab.vue'
import PrivateKeyTab from './tabs/private-key-tab.vue'
import BlacklistTab from './tabs/blacklist-tab.vue'
import AppPermissionsTab from './tabs/app-permissions-tab.vue'
import SystemTab from './tabs/system-tab.vue'
import ModulesTab from './tabs/modules-tab.vue'
import WhatsNewTab from './tabs/whats-new-tab.vue'
import {
  SC_SettingsWork,
  SC_SettingsPage,
  SC_SettingsContentWrapper,
  SC_SettingsSidebar,
  SC_SettingsSidebarItem,
  SC_SettingsMain,
} from './settings-page.styled'
defineOptions({ name: 'SettingsPage' })
import { useSettingsPage } from '@/features/settings/use-settings-page'
const { t, activeTab, selectTab, SETTINGS_TABS } = useSettingsPage()
</script>

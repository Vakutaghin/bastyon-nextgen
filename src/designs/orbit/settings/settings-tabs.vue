<script setup lang="ts">
import { defineAsyncComponent, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  SlidersHorizontal,
  PanelsTopLeft,
  Bell,
  MessagesSquare,
  HardDrive,
  Puzzle,
  KeyRound,
  Ban,
  ShieldCheck,
  History,
} from '@lucide/vue'
import { useSettingsPage } from '@/features/settings/use-settings-page'
import Confirmation from '../actions/confirmation.vue'
import { provideQuestion } from './use-question'
import { SC_Frame, SC_Panel } from './styled'
import TopicLink from '../help/topic-link.vue'
import { useAuthStore } from '@/blockchain'

const { t, activeTab, selectTab, SETTINGS_TABS } = useSettingsPage()
const { question, cancel } = provideQuestion()
const auth = useAuthStore()
const route = useRoute()
watch([() => route.fullPath, () => auth.accountEpoch], cancel)
const icons = {
  general: SlidersHorizontal,
  layout: PanelsTopLeft,
  notifications: Bell,
  chats: MessagesSquare,
  system: HardDrive,
  modules: Puzzle,
  privateKey: KeyRound,
  blacklist: Ban,
  appPermissions: ShieldCheck,
  whatsNew: History,
}
const tabs = {
  general: defineAsyncComponent(() => import('./general-tab.vue')),
  layout: defineAsyncComponent(() => import('./layout-tab.vue')),
  notifications: defineAsyncComponent(() => import('./notifications-tab.vue')),
  chats: defineAsyncComponent(() => import('../messenger/chat-preferences.vue')),
  system: defineAsyncComponent(() => import('./system-tab.vue')),
  modules: defineAsyncComponent(() => import('./modules-tab.vue')),
  privateKey: defineAsyncComponent(() => import('./private-key-tab.vue')),
  blacklist: defineAsyncComponent(() => import('./blacklist-tab.vue')),
  appPermissions: defineAsyncComponent(() => import('./app-permissions-tab.vue')),
  whatsNew: defineAsyncComponent(() => import('./whats-new-tab.vue')),
}
</script>
<template>
  <SC_Frame data-testid="orbit-settings">
    <nav ref="sidebarRef" :aria-label="t('settings.title')">
      <button
        v-for="tab in SETTINGS_TABS"
        :key="tab.key"
        :data-tab="tab.key"
        :aria-current="activeTab === tab.key ? 'page' : undefined"
        type="button"
        @click="selectTab(tab.key)"
      >
        <component :is="icons[tab.key]" :size="19" aria-hidden="true" />{{ t(tab.labelKey) }}
      </button>
    </nav>
    <SC_Panel :key="activeTab + auth.accountEpoch" :data-panel="activeTab">
      <template v-if="activeTab === 'chats'">
        <h2>{{ t('settings.tabs.chats') }} <TopicLink topic="settings#chats" /></h2>
        <section class="card">
          <component
            :is="tabs.chats"
            :key="String(route.query.section)"
            :initial="String(route.query.section || 'privacy')"
          />
        </section>
      </template>
      <component v-else :is="tabs[activeTab]" />
    </SC_Panel>
  </SC_Frame>
  <Confirmation v-if="question" :question="question" @close="question = undefined" />
</template>

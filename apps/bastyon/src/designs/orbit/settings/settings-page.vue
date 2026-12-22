<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import OrbitShell from '../layout/orbit-shell.vue'
import GlobalSearch from '../search/global-search.vue'
import FeedFilters from '../feed/feed-filters.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { useFeedPage } from '../feed/use-feed-page'
import { SC_Notice } from '../feed/styled'
const { state, command, dialog } = useFeedPage(true)
const { t } = useI18n()
const SettingsTabs = defineAsyncComponent(() => import('./settings-tabs.vue'))
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <SettingsTabs v-if="state.account" />
    <SC_Notice v-else data-testid="settings-guest">
      <OrbitButton @click="command('signIn')">{{ t('shelf.signInButton') }}</OrbitButton>
    </SC_Notice>
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>

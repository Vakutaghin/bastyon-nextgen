<script setup lang="ts">
import QueueReturn from '../catalog/queue-return.vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft } from '@lucide/vue'
import { useHistoryNav } from '@/composables/use-history-nav'
import OrbitShell from '../layout/orbit-shell.vue'
import GlobalSearch from '../search/global-search.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { useFeedPage } from '../feed/use-feed-page'
import FeedAside from '../feed/feed-aside.vue'
import FeedFilters from '../feed/feed-filters.vue'
import PostContent from './post-content.vue'
const { t } = useI18n()
const { canBack, go } = useHistoryNav()
const { state, command, dialog } = useFeedPage(true)
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #right="{ close }"
      ><FeedAside
        @dismiss="close"
        @top="command('topAccounts')"
        @tags="dialog = 'tags'"
        @filter="command('feed')"
    /></template>
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <template #actions
      ><QueueReturn /><OrbitButton variant="soft" @click="canBack ? go('back') : command('feed')"
        ><ArrowLeft :size="17" />{{
          t(canBack ? 'header.back' : 'sidebarData.tabs.feed')
        }}</OrbitButton
      ></template
    >
    <PostContent @filter="command('feed')" />
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>

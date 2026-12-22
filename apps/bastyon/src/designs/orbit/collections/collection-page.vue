<script setup lang="ts">
import QueueReturn from '../catalog/queue-return.vue'
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useFeedPage } from '../feed/use-feed-page'
import OrbitShell from '../layout/orbit-shell.vue'
import FeedFilters from '../feed/feed-filters.vue'
import GlobalSearch from '../search/global-search.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Notice } from '../feed/styled'
import CollectionShelf from './collection-shelf.vue'
import PrivateCollection from './private-collection.vue'
import PublicCollection from './public-collection.vue'
const { t } = useI18n()
const route = useRoute()
const { state, command, dialog } = useFeedPage(true)
const login = ref(false)
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <template #actions><QueueReturn /> </template>
    <PublicCollection
      v-if="route.name === 'collection'"
      :key="route.path"
      @login="login = true"
      @filter="command('feed')"
    />
    <SC_Notice v-else-if="!state.account"
      >{{ t('shelf.signIn')
      }}<OrbitButton @click="command('signIn')">{{
        t('shelf.signInButton')
      }}</OrbitButton></SC_Notice
    >
    <PrivateCollection
      v-else-if="route.name === 'library'"
      :key="route.path"
      @filter="command('feed')"
    />
    <CollectionShelf v-else />
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
    <OrbitDialog v-model:open="login" :title="t('header.signIn')"
      ><OrbitButton @click="command('signIn')">{{ t('header.signIn') }}</OrbitButton></OrbitDialog
    >
  </OrbitShell>
</template>

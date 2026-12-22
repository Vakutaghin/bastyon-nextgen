<script setup lang="ts">
import QueueReturn from '../catalog/queue-return.vue'
import { useI18n } from 'vue-i18n'
import { LogIn, Play } from '@lucide/vue'
import type { MediaType } from '@/services/media/media-post'
import OrbitShell from '../layout/orbit-shell.vue'
import { useFeedPage } from '../feed/use-feed-page'
import FeedFilters from '../feed/feed-filters.vue'
import GlobalSearch from '../search/global-search.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { computed, ref, useTemplateRef } from 'vue'
import { SC_Create } from '../layout/panels.styled'
import CatalogContent from './catalog-content.vue'
import { useRoute } from 'vue-router'
const route = useRoute()
const kind = computed<MediaType>(() => (route.name === 'audio' ? 'audio' : 'video'))
const { t } = useI18n()
const { state, command, dialog } = useFeedPage(true)
const login = ref(false)
const catalog = useTemplateRef<InstanceType<typeof CatalogContent>>('catalog')
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <template #actions
      ><QueueReturn />

      <SC_Create>
        <OrbitButton
          v-if="catalog?.feedVisible && catalog.playable.length"
          :aria-label="t('media.playAll')"
          :title="t('media.playAll')"
          data-testid="play-all"
          @click="catalog.startList()"
        >
          <Play :size="20" /><span>{{ t('media.playAll') }}</span></OrbitButton
        >
      </SC_Create>
    </template>
    <CatalogContent
      ref="catalog"
      :key="kind"
      :kind="kind"
      @login="login = true"
      @filter="command('feed')"
    />
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
    <OrbitDialog v-model:open="login" :title="t('header.signIn')">
      <OrbitButton @click="command('signIn')"
        ><LogIn :size="18" />{{ t('header.signIn') }}</OrbitButton
      >
    </OrbitDialog>
  </OrbitShell>
</template>

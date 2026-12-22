<script setup lang="ts">
import { ArrowLeft, BookOpen } from '@lucide/vue'
import { useHelpPanel } from '@/features/help/use-help-panel'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import HelpArticle from './help-article.vue'

const { t, help, library, failed, retry, topic, openFull } = useHelpPanel()
</script>
<template>
  <OrbitDialog
    :open="!!help.panelTopic"
    :title="t('help.title')"
    placement="right"
    @update:open="help.closePanel()"
  >
    <div ref="body">
      <div v-if="failed">
        {{ t('help.loadFailed') }} <OrbitButton @click="retry">{{ t('help.retry') }}</OrbitButton>
      </div>
      <div v-else-if="!library" role="status">{{ t('help.loading') }}</div>
      <HelpArticle v-else-if="topic" :key="topic.id" :library="library" :topic="topic" compact />
      <div v-else>{{ t('help.notFound') }}</div>
    </div>
    <template #actions>
      <OrbitButton v-if="help.panel.length > 1" variant="ghost" @click="help.backInPanel()">
        <ArrowLeft :size="17" />{{ t('help.panel.back') }}
      </OrbitButton>
      <OrbitButton @click="openFull"><BookOpen :size="17" />{{ t('help.panel.open') }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>

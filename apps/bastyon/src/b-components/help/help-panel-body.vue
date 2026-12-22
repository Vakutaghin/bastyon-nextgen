<template>
  <div ref="body">
    <SC_State v-if="failed">
      {{ t('help.loadFailed') }}
      <div>
        <SC_PanelButton type="button" @click="retry">{{ t('help.retry') }}</SC_PanelButton>
      </div>
    </SC_State>
    <SC_State v-else-if="!library">{{ t('help.loading') }}</SC_State>
    <SC_State v-else-if="!topic">{{ t('help.notFound') }}</SC_State>
    <SC_Compact v-else>
      <HelpArticle :topic="topic" :library="library" compact />
    </SC_Compact>
  </div>
</template>

<script setup lang="ts">
import { useHelpPanel } from '@/features/help/use-help-panel'
import HelpArticle from './help-article.vue'
import { SC_Compact, SC_PanelButton, SC_State } from './styled'

const { t, library, failed, retry, topic } = useHelpPanel()
</script>

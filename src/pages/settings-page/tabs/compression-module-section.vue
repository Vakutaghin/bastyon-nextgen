<template>
  <!-- Модуль сжатия видео (десктоп): FFmpeg, скачанный по просьбе пользователя. -->
  <SC_ModuleCard v-if="desktop && store.available !== null">
    <SC_ModuleHead>
      <SC_ModuleTitle
        >{{ t('videoStudio.module.title') }} <HelpLink topic="video-compression"
      /></SC_ModuleTitle>
      <SC_ModuleStatus>{{ statusLabel }}</SC_ModuleStatus>
    </SC_ModuleHead>
    <SC_ModuleDesc>{{ t('videoStudio.module.description') }}</SC_ModuleDesc>
    <ModuleInfo module="compression" />

    <SC_ModuleActions v-if="store.installing">
      <span role="status">{{
        t('videoStudio.module.downloadingShort', { percent: store.percent })
      }}</span>
      <Button size="small" @click="store.cancel()">{{ t('videoStudio.module.cancel') }}</Button>
    </SC_ModuleActions>
    <SC_ModuleActions v-else-if="store.installed">
      <Button size="small" danger @click="onRemove">{{ t('videoStudio.module.remove') }}</Button>
    </SC_ModuleActions>
    <SC_ModuleActions v-else-if="store.supported && !store.available">
      <Button size="small" @click="store.install()">
        {{ t('videoStudio.module.downloadSized', { size: formatFileSize(store.size) }) }}
      </Button>
    </SC_ModuleActions>
    <SC_ModuleError v-if="store.error" role="alert">{{ store.error }}</SC_ModuleError>
  </SC_ModuleCard>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Button from '@/components/button'
import ModuleInfo from './module-info.vue'
import {
  SC_ModuleActions,
  SC_ModuleCard,
  SC_ModuleDesc,
  SC_ModuleError,
  SC_ModuleHead,
  SC_ModuleStatus,
  SC_ModuleTitle,
} from './compression-module-section.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useCompressionModuleSection } from '@/features/settings/use-compression-module-section'
const { t, store, desktop, statusLabel, onRemove, formatFileSize } = useCompressionModuleSection(
  (options) => Modal.confirm(options)
)
</script>

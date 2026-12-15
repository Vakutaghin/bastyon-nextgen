<script setup lang="ts">
import CompressionModuleSection from './compression-module-section.vue'
import IpfsSection from './ipfs-section.vue'
import MeshModuleSection from './mesh-module-section.vue'
import TorModuleSection from './tor-module-section.vue'
import VoiceInputSection from './voice-input-section.vue'
import HelpLink from '../help/topic-link.vue'
import { useModulesTab } from '@/features/settings/use-modules-tab'
const { t, storage, formatFileSize } = useModulesTab()
</script>

<template>
  <h2>{{ t('settings.tabs.modules') }} <HelpLink topic="settings#modules" /></h2>
  <p>
    {{ t('settings.modules.intro') }}
    <template v-if="storage.usage">
      {{ t('settings.modules.total', { size: formatFileSize(storage.modulesTotal) }) }}
    </template>
    <template v-if="storage.available">{{ t('settings.modules.updates') }}</template>
  </p>

  <IpfsSection />
  <TorModuleSection />
  <VoiceInputSection />
  <CompressionModuleSection />
  <MeshModuleSection />
</template>

<template>
  <SC_SettingsSectionTitle
    >{{ t('settings.tabs.modules') }} <HelpLink topic="settings#modules"
  /></SC_SettingsSectionTitle>
  <SC_ModulesIntro>
    {{ t('settings.modules.intro') }}
    <template v-if="storage.usage">
      {{ t('settings.modules.total', { size: formatFileSize(storage.modulesTotal) }) }}
    </template>
    <template v-if="storage.available">{{ t('settings.modules.updates') }}</template>
  </SC_ModulesIntro>

  <IpfsSection />
  <TorModuleSection />
  <VoiceInputSection />
  <CompressionModuleSection />
  <MeshModuleSection />
</template>

<script setup lang="ts">
import { SC_SettingsSectionTitle } from '../settings-page-main.styled'
import { SC_ModulesIntro } from './compression-module-section.styled'
import CompressionModuleSection from './compression-module-section.vue'
import IpfsSection from './ipfs-section.vue'
import MeshModuleSection from './mesh-module-section.vue'
import TorModuleSection from './tor-module-section.vue'
import VoiceInputSection from './voice-input-section.vue'
import HelpLink from '@/b-components/help/help-link.vue'
import { useModulesTab } from '@/features/settings/use-modules-tab'
const { t, storage, formatFileSize } = useModulesTab()
</script>

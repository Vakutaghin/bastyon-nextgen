<script setup lang="ts">
import OrbitButton from '../controls/orbit-button.vue'
import { useQuestion } from './use-question'

import ModuleInfo from './module-info.vue'
import HelpLink from '../help/topic-link.vue'
import { useCompressionModuleSection } from '@/features/settings/use-compression-module-section'
const { t, store, desktop, statusLabel, onRemove, formatFileSize } =
  useCompressionModuleSection(useQuestion())
</script>

<template>
  <section class="card" v-if="desktop && store.available !== null">
    <div class="bar">
      <h3>{{ t('videoStudio.module.title') }} <HelpLink topic="video-compression" /></h3>
      <small>{{ statusLabel }}</small>
    </div>
    <p>{{ t('videoStudio.module.description') }}</p>
    <ModuleInfo module="compression" />

    <div class="options" v-if="store.installing">
      <span role="status">{{
        t('videoStudio.module.downloadingShort', { percent: store.percent })
      }}</span>
      <OrbitButton @click="store.cancel()">{{ t('videoStudio.module.cancel') }}</OrbitButton>
    </div>
    <div class="options" v-else-if="store.installed">
      <OrbitButton variant="danger" @click="onRemove">{{
        t('videoStudio.module.remove')
      }}</OrbitButton>
    </div>
    <div class="options" v-else-if="store.supported && !store.available">
      <OrbitButton @click="store.install()">
        {{ t('videoStudio.module.downloadSized', { size: formatFileSize(store.size) }) }}
      </OrbitButton>
    </div>
    <p class="warning" v-if="store.error" role="alert">{{ store.error }}</p>
  </section>
</template>

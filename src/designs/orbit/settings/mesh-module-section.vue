<script setup lang="ts">
import OrbitButton from '../controls/orbit-button.vue'
import { useQuestion } from './use-question'

import ModuleInfo from './module-info.vue'
import HelpLink from '../help/topic-link.vue'
const props = defineProps<{
  /** На странице «Mesh-сети»: карточка — только пока модуль нужно скачать. */
  page?: boolean
}>()
import { useMeshModuleSection } from '@/features/settings/use-mesh-module-section'
const { t, store, visible, statusLabel, onRemove, formatFileSize } = useMeshModuleSection(
  props,
  useQuestion()
)
</script>

<template>
  <section class="card" v-if="visible">
    <div class="bar">
      <h3>{{ t('mesh.module.title') }} <HelpLink topic="mesh" /></h3>
      <small>{{ statusLabel }}</small>
    </div>
    <p>{{ t('mesh.module.description') }}</p>
    <ModuleInfo module="mesh" />

    <div class="options" v-if="store.installing">
      <span role="status">{{ t('mesh.module.downloading', { percent: store.percent }) }}</span>
      <OrbitButton @click="store.cancel()">{{ t('mesh.module.cancel') }}</OrbitButton>
    </div>
    <div class="options" v-else-if="store.supported && !store.installed">
      <OrbitButton :variant="page ? 'primary' : 'soft'" @click="store.install()">
        {{ t('mesh.module.download', { size: formatFileSize(store.size) }) }}
      </OrbitButton>
    </div>
    <div class="options" v-else-if="store.installed">
      <OrbitButton v-if="store.supported && !store.current" @click="store.install()">
        {{ t('mesh.module.update', { size: formatFileSize(store.size) }) }}
      </OrbitButton>
      <OrbitButton v-if="!page" variant="danger" @click="onRemove">
        {{ t('mesh.module.remove') }}
      </OrbitButton>
    </div>
    <p class="warning" v-if="store.error" role="alert">{{ store.error }}</p>
  </section>
</template>

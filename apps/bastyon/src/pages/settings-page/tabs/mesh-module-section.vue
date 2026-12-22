<template>
  <!-- Модуль mesh-сетей (десктоп): радио и Reticulum, скачанные по просьбе
       пользователя. На странице «Mesh-сети» — только пока его нет или он
       устарел, в настройках — всегда. -->
  <SC_ModuleCard v-if="visible">
    <SC_ModuleHead>
      <SC_ModuleTitle>{{ t('mesh.module.title') }} <HelpLink topic="mesh" /></SC_ModuleTitle>
      <SC_ModuleStatus>{{ statusLabel }}</SC_ModuleStatus>
    </SC_ModuleHead>
    <SC_ModuleDesc>{{ t('mesh.module.description') }}</SC_ModuleDesc>
    <ModuleInfo module="mesh" />

    <SC_ModuleActions v-if="store.installing">
      <span role="status">{{ t('mesh.module.downloading', { percent: store.percent }) }}</span>
      <Button size="small" @click="store.cancel()">{{ t('mesh.module.cancel') }}</Button>
    </SC_ModuleActions>
    <SC_ModuleActions v-else-if="store.supported && !store.installed">
      <Button :type="page ? 'primary' : 'default'" size="small" @click="store.install()">
        {{ t('mesh.module.download', { size: formatFileSize(store.size) }) }}
      </Button>
    </SC_ModuleActions>
    <SC_ModuleActions v-else-if="store.installed">
      <Button v-if="store.supported && !store.current" size="small" @click="store.install()">
        {{ t('mesh.module.update', { size: formatFileSize(store.size) }) }}
      </Button>
      <Button v-if="!page" size="small" danger @click="onRemove">
        {{ t('mesh.module.remove') }}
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
const props = defineProps<{
  /** На странице «Mesh-сети»: карточка — только пока модуль нужно скачать. */
  page?: boolean
}>()
import { useMeshModuleSection } from '@/features/settings/use-mesh-module-section'
const { t, store, visible, statusLabel, onRemove, formatFileSize } = useMeshModuleSection(
  props,
  (options) => Modal.confirm(options)
)
</script>

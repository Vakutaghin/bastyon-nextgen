<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { useIpfsWindows } from './use-open-ipfs'
const { t } = useI18n()
const IpfsViewer = defineAsyncComponent(() => import('./ipfs-viewer.vue'))
const IpfsModule = defineAsyncComponent(() => import('./ipfs-module.vue'))
const { ipfs, question, busy, cancel, accept, viewer } = useIpfsWindows()
const Content = () => {
  const content = question.value?.content
  return typeof content === 'function' ? content() : content
}
</script>
<template>
  <IpfsModule v-if="ipfs.modalOpen" />
  <IpfsViewer v-if="viewer.open" />
  <OrbitDialog
    v-if="question"
    :open="true"
    :title="typeof question.title === 'string' ? question.title : 'IPFS'"
    @update:open="cancel"
  >
    <Content />
    <template #actions>
      <OrbitButton v-if="question.cancelText" variant="ghost" @click="cancel">{{
        question.cancelText
      }}</OrbitButton>
      <OrbitButton :variant="question.danger ? 'danger' : 'primary'" :busy="busy" @click="accept">{{
        question.okText || t('common.close')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>

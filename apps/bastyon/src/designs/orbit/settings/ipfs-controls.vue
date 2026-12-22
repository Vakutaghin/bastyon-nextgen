<script setup lang="ts">
import { useIpfsControls } from '@/features/settings/use-ipfs-controls'
import OrbitButton from '../controls/orbit-button.vue'
import TopicLink from '../help/topic-link.vue'
import { useQuestion } from './use-question'
const emit = defineEmits<{ browser: []; close: [] }>()
const {
  t,
  statusLine,
  showProgress,
  progressPct,
  status,
  ipfs,
  busy,
  onEnable,
  installed,
  openMyFiles,
} = useIpfsControls(useQuestion())
function showFiles() {
  openMyFiles()
  emit('close')
}
</script>
<template>
  <div class="bar">
    <strong>{{ statusLine }}</strong
    ><TopicLink topic="ipfs-module" />
  </div>
  <progress v-if="showProgress" max="100" :value="progressPct" :aria-label="statusLine" />
  <div class="options">
    <OrbitButton v-if="status === 'running'" @click="ipfs.stop()">{{
      t('header.ipfsStopBtn')
    }}</OrbitButton>
    <OrbitButton v-else :busy="busy" @click="onEnable">{{
      t(installed ? 'header.ipfsStartBtn' : 'header.ipfsInstallBtn')
    }}</OrbitButton>
    <OrbitButton v-if="status === 'installing'" variant="danger" @click="ipfs.abortInstall()">{{
      t('header.ipfsAbortInstall')
    }}</OrbitButton>
    <OrbitButton variant="soft" @click="showFiles">{{ t('header.ipfsMyFilesBtn') }}</OrbitButton>
    <OrbitButton variant="soft" @click="$emit('browser')">{{
      t('header.ipfsBrowserBtn')
    }}</OrbitButton>
  </div>
  <p>{{ t('header.ipfsMenuHint') }}</p>
</template>

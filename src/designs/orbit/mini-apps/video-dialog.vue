<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMiniAppVideoDialog } from '@/features/mini-apps/use-mini-app-video-dialog'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import VideoPanel from '../composer/video-panel.vue'
import { SC_Content } from './styled'
const { VIDEO_ONLY, t, appName, uploaded, busy, getAuth, noTitle, onUploaded, attach, close } =
  useMiniAppVideoDialog()
const panel = ref<InstanceType<typeof VideoPanel>>()
const picker = ref<HTMLInputElement>()
const editor = {
  videoAuth: getAuth,
  caption: ref(noTitle()),
  onVideoUploaded: onUploaded,
  clearUploadedVideoUrl: () => {
    uploaded.value = null
  },
  requireLogin: close,
  uploadedVideoUrl: computed(() => uploaded.value?.link ?? ''),
  setVideoUploading: (active: boolean) => {
    busy.value = active
  },
  submitting: ref(false),
}
function pick() {
  const file = picker.value?.files?.[0]
  if (file) panel.value?.start(file)
  if (picker.value) picker.value.value = ''
}
</script>
<template>
  <OrbitDialog
    :open="true"
    :title="t('miniapps.videoTitle', { name: appName })"
    @update:open="close"
  >
    <SC_Content>
      <p>{{ t('miniapps.videoLead') }}</p>
      <input ref="picker" type="file" :accept="VIDEO_ONLY" hidden @change="pick" />
      <OrbitButton v-if="!busy && !uploaded" variant="soft" @click="picker?.click()">{{
        t('videoStudio.pick')
      }}</OrbitButton>
      <VideoPanel ref="panel" :editor="editor" />
    </SC_Content>
    <template #actions>
      <OrbitButton variant="ghost" @click="close">{{ t('miniapps.cancel') }}</OrbitButton>
      <OrbitButton :disabled="!uploaded || busy" @click="attach">{{
        t('miniapps.videoAttach')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>

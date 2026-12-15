<script setup lang="ts">
import { ChevronUp, ChevronDown, CloudUpload, X } from '@lucide/vue'
import { useUploadsPanel } from '@/features/media/studio/use-uploads-panel'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Queue } from './uploads.styled'
defineProps<{ floating?: boolean }>()
const { t, store, visible, headerText, isActive, statusOf } = useUploadsPanel()
</script>
<template>
  <SC_Queue
    v-if="visible"
    :class="{ floating }"
    :aria-label="t('videoStudio.panelTitle')"
    data-testid="upload-queue"
  >
    <header>
      <CloudUpload :size="20" />
      <strong>{{ headerText }}</strong>
      <OrbitButton
        variant="ghost"
        :icon-label="t(store.panelCollapsed ? 'videoStudio.expand' : 'videoStudio.collapse')"
        :aria-expanded="!store.panelCollapsed"
        @click="store.panelCollapsed = !store.panelCollapsed"
        ><component :is="store.panelCollapsed ? ChevronDown : ChevronUp" :size="18"
      /></OrbitButton>
      <OrbitButton
        variant="ghost"
        :icon-label="t('videoStudio.closePanel')"
        @click="store.panelHidden = true"
        ><X :size="18"
      /></OrbitButton>
    </header>
    <ul v-if="!store.panelCollapsed">
      <li v-for="job in store.jobs" :key="job.id">
        <button type="button" @click="store.openDialog(job.id)">
          <b>{{ job.title.trim() || job.fileName }}</b>
          <small :class="{ error: job.status === 'error' || job.postStatus === 'error' }">{{
            statusOf(job)
          }}</small>
          <progress
            v-if="isActive(job)"
            :value="job.waiting ? undefined : job.progress"
            max="100"
            :aria-label="job.fileName"
          />
        </button>
        <OrbitButton
          v-if="job.status === 'done' && job.postStatus !== 'sending'"
          variant="soft"
          @click="store.openDialog(job.id)"
          >{{ t('postComposer.publish') }}</OrbitButton
        >
        <OrbitButton
          v-if="!isActive(job) && job.postStatus !== 'sending' && job.postStatus !== 'waiting'"
          variant="ghost"
          :icon-label="t('videoStudio.remove')"
          @click="store.dismiss(job.id)"
          ><X :size="16"
        /></OrbitButton>
      </li>
    </ul>
  </SC_Queue>
</template>

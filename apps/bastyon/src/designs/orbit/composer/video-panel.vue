<script setup lang="ts">
import { watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { PlayCircle } from '@lucide/vue'
import { useComposerVideo } from '@/features/posts/use-composer-video'
import type { PostComposer } from '@/features/posts/composer/use-post-composer'
import OrbitButton from '../controls/orbit-button.vue'
import CoverRow from './cover-row.vue'
const { t } = useI18n()
const props = defineProps<{
  editor: Pick<
    PostComposer,
    | 'videoAuth'
    | 'caption'
    | 'onVideoUploaded'
    | 'clearUploadedVideoUrl'
    | 'requireLogin'
    | 'uploadedVideoUrl'
    | 'setVideoUploading'
    | 'submitting'
  >
}>()
const {
  videoAuth,
  caption,
  onVideoUploaded,
  clearUploadedVideoUrl,
  requireLogin,
  uploadedVideoUrl,
  setVideoUploading,
  submitting,
} = props.editor
const {
  state,
  percent,
  file,
  fileLabel,
  cover,
  busy,
  isAudio,
  errorText,
  start,
  cancel,
  retry,
  remove,
  restore,
  reset,
  setCover,
  retryCover,
} = useComposerVideo({
  getAuth: videoAuth,
  getTitle: () => caption.value,
  onUploaded: onVideoUploaded,
  onRemoved: clearUploadedVideoUrl,
  onAuthRequired: requireLogin,
})
watch(
  uploadedVideoUrl,
  (pointer) => {
    if (pointer) restore(pointer)
    else if (state.value === 'done') reset()
  },
  { immediate: true }
)
watch(busy, setVideoUploading)
onBeforeUnmount(() => {
  reset()
  setVideoUploading(false)
})
defineExpose({ start: (picked: File) => start(picked) })
</script>
<template>
  <div class="box" v-if="state !== 'idle'">
    <div v-if="state === 'uploading'" role="status">
      <div class="row">
        <strong>{{ fileLabel }}</strong>
        <OrbitButton variant="ghost" :disabled="submitting" @click="cancel">{{
          t('postComposer.videoCancel')
        }}</OrbitButton>
      </div>
      <progress
        :value="percent"
        max="100"
        :aria-label="t('postComposer.videoUploading', { percent })"
      />
      <small
        >{{ t('postComposer.videoUploading', { percent }) }} -
        {{ t('postComposer.videoKeepOpen') }}</small
      >
    </div>
    <div class="row" v-else-if="state === 'done'">
      <PlayCircle :size="19" /><span
        >{{ t(isAudio ? 'postComposer.audioAttached' : 'postComposer.videoAttached') }}
        {{ fileLabel }}</span
      >
      <OrbitButton variant="ghost" :disabled="submitting" @click="remove">{{
        t('postComposer.videoRemove')
      }}</OrbitButton>
    </div>
    <div class="row" v-else role="alert">
      <span>{{ errorText }}</span>
      <OrbitButton variant="soft" :disabled="submitting" @click="retry">{{
        t('postComposer.videoRetry')
      }}</OrbitButton>
      <OrbitButton variant="ghost" :disabled="submitting" @click="reset">{{
        t('postComposer.videoCancel')
      }}</OrbitButton>
    </div>
    <CoverRow
      v-if="cover && file && state !== 'error'"
      :media="file"
      :cover="cover.state"
      :disabled="submitting"
      @pick="setCover"
      @retry="retryCover"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Upload, ChevronDown, SlidersHorizontal } from '@lucide/vue'
import { useUploadDialog } from '@/features/media/studio/use-upload-dialog'
import { formatFileSize } from '@/helpers/common/format-file-size'
import { getFfmpegMissingInstruction } from '@/features/media/studio/ffmpeg-instruction'
import { MAX_TAGS } from '@/features/posts/composer-constants'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSwitch from '../controls/orbit-switch.vue'
import OrbitField from '../controls/orbit-field.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import CoverPicker from '../composer/cover-picker.vue'
import PostOptions from '../composer/post-options.vue'
import TagField from '../composer/tag-field.vue'
import { SC_Editor } from '../composer/styled'
import { SC_Upload } from './uploads.styled'
const {
  t,
  store,
  job,
  active,
  coverFile,
  sending,
  canPublish,
  postHint,
  settingsOpen,
  settingsSummary,
  isTrial,
  paidAvailable,
  desktop,
  compression,
  compress,
  dragging,
  maxSize,
  moduleSize,
  percent,
  statusText,
  pick,
  onPicked,
  onDrop,
  addTag,
  onText,
  addTextTags,
  removeTag,
  removeLastTag,
  publish,
} = useUploadDialog()

const visibility = computed({
  get: () => job.value?.post.visibility ?? '0',
  set: (value: string) => {
    if (job.value) store.updatePost(job.value.id, { visibility: value })
  },
})
const options = {
  visibility,
  isTrial,
  paidVisibilityAvailable: paidAvailable,
  submitting: sending,
  effectiveVisibility: computed(() => (isTrial.value ? '0' : visibility.value)),
  language: computed({
    get: () => job.value?.post.language ?? '',
    set: (language: string) => {
      if (job.value) store.updatePost(job.value.id, { language })
    },
  }),
  scheduledTime: computed(() => job.value?.post.scheduledTime ?? 0),
  setScheduledTime: (value: number) => {
    if (job.value) store.updatePost(job.value.id, { scheduledTime: value > 1 ? value : 0 })
  },
}
</script>
<template>
  <OrbitDialog
    :open="store.dialogOpen"
    placement="editor"
    :title="job ? job.title.trim() || job.fileName : t('videoStudio.title')"
    @update:open="store.closeDialog()"
  >
    <SC_Upload v-if="!job">
      <div
        class="drop"
        :class="{ dragging }"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
      >
        <Upload :size="32" />
        <strong>{{ t('videoStudio.dropTitle') }}</strong>
        <small>{{ t('videoStudio.dropHint', { max: maxSize }) }}</small>
        <OrbitButton @click="pick">{{ t('videoStudio.pick') }}</OrbitButton>
        <input
          ref="fileInput"
          type="file"
          accept="video/*,audio/*"
          hidden
          :aria-label="t('videoStudio.pick')"
          @change="onPicked"
        />
      </div>
      <template v-if="desktop">
        <OrbitSwitch
          v-if="compression.available"
          v-model="compress"
          :label="t('videoStudio.compress')"
          :description="t('videoStudio.compressHint')"
        />
        <div v-else-if="compression.supported">
          <small>{{ t('videoStudio.module.offer', { size: moduleSize }) }}</small>
          <template v-if="compression.installing">
            <progress
              max="100"
              :value="compression.percent"
              :aria-label="t('videoStudio.compress')"
            />
            <div>
              <small role="status">{{
                t('videoStudio.module.downloading', { percent: percent(compression.percent) })
              }}</small>
              <OrbitButton variant="soft" type="button" @click="compression.cancel()">
                {{ t('videoStudio.module.cancel') }}
              </OrbitButton>
            </div>
          </template>
          <div v-else>
            <OrbitButton variant="soft" type="button" @click="compression.install()">
              {{ t('videoStudio.module.download') }}
            </OrbitButton>
          </div>
          <small v-if="compression.error" class="error" role="alert">{{ compression.error }}</small>
        </div>
        <small v-else-if="compression.available === false">
          {{ t('videoStudio.compressNeedsFfmpeg') }} {{ getFfmpegMissingInstruction() }}
        </small>
      </template>
      <small>{{ t('videoStudio.backgroundHint') }}</small>
    </SC_Upload>
    <SC_Upload v-else>
      <small>{{ job.fileName }} - {{ formatFileSize(job.size) }}</small>
      <progress
        v-if="active"
        :value="job.waiting ? undefined : job.progress"
        max="100"
        :aria-label="statusText"
      />
      <strong role="status" :class="{ error: job.status === 'error' }">{{ statusText }}</strong>
      <small v-if="job.compressSkipped">{{
        t('videoStudio.skipped.' + job.compressSkipped)
      }}</small>
      <small v-if="active">{{ t('videoStudio.backgroundHint') }}</small>
      <OrbitField
        :model-value="job.title"
        :label="t('videoStudio.titleLabel')"
        :maxlength="120"
        :hint="t('videoStudio.titleHint')"
        :disabled="sending"
        @update:model-value="store.setTitle(job!.id, $event)"
        @blur="store.commitTitle(job.id)"
      />
      <CoverPicker
        v-if="job.cover && coverFile"
        :key="job.id"
        :media="coverFile"
        :cover="job.cover"
        :disabled="sending"
        @pick="(image, source, time) => store.setCover(job!.id, image, source, time)"
        @retry="store.retryCover(job!.id)"
      />
      <SC_Editor>
        <label
          >{{ t('videoStudio.textLabel') }}
          <textarea
            rows="3"
            :value="job.post.message"
            :placeholder="t('videoStudio.textPlaceholder')"
            :disabled="sending"
            @input="onText(($event.target as HTMLTextAreaElement).value)"
            @blur="addTextTags"
          />
        </label>
        <TagField
          :tags="job.post.tags"
          :full="job.post.tags.length >= MAX_TAGS"
          :max="MAX_TAGS"
          :input-value="job.post.tagInput"
          :disabled="sending"
          :language="job.post.language"
          @update:input-value="(value: string) => store.updatePost(job!.id, { tagInput: value })"
          @add="addTag"
          @remove="removeTag"
          @backspace="removeLastTag"
        />
        <OrbitButton
          variant="ghost"
          class="options"
          :aria-expanded="settingsOpen"
          :aria-label="t('postComposer.settingsLabel', { summary: settingsSummary })"
          :disabled="sending"
          @click="settingsOpen = !settingsOpen"
          ><SlidersHorizontal :size="18" /><span>{{ settingsSummary }}</span
          ><ChevronDown :size="16"
        /></OrbitButton>
        <PostOptions v-if="settingsOpen" :editor="options" />
      </SC_Editor>
      <small
        v-if="postHint"
        role="status"
        :class="{ error: job.postStatus === 'error' }"
        data-testid="video-post-hint"
        >{{ postHint }}</small
      >

      <footer>
        <template v-if="job.status === 'error'">
          <OrbitButton variant="soft" type="button" @click="store.dismiss(job.id)">
            {{ t('videoStudio.remove') }}
          </OrbitButton>
          <OrbitButton type="button" @click="store.retry(job.id)">
            {{ t('videoStudio.retry') }}
          </OrbitButton>
        </template>
        <template v-else-if="job.postStatus === 'waiting'">
          <OrbitButton variant="soft" type="button" @click="store.cancelPublish(job.id)">
            {{ t('videoStudio.cancelPublish') }}
          </OrbitButton>
          <OrbitButton type="button" @click="store.closeDialog()">
            {{ t('videoStudio.minimize') }}
          </OrbitButton>
        </template>
        <template v-else>
          <template v-if="active">
            <OrbitButton variant="soft" type="button" @click="store.cancel(job.id)">
              {{ t('videoStudio.cancelUpload') }}
            </OrbitButton>
            <OrbitButton variant="soft" type="button" @click="store.closeDialog()">
              {{ t('videoStudio.minimize') }}
            </OrbitButton>
          </template>
          <OrbitButton
            variant="soft"
            v-else
            type="button"
            :disabled="sending"
            @click="store.closeDialog()"
          >
            {{ t('videoStudio.saveWithoutPost') }}
          </OrbitButton>
          <OrbitButton type="button" :disabled="!canPublish" @click="publish">
            {{ t('postComposer.publish') }}
          </OrbitButton>
        </template>
      </footer>
    </SC_Upload></OrbitDialog
  >
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { GripVertical, X, Plus, Music } from '@lucide/vue'
import { usePointerReorder } from '@/composables/use-pointer-reorder'
import { AUDIO_ACCEPT } from '@/features/posts/composer/audio-file'
import type { PostComposer } from '@/features/posts/composer/use-post-composer'
import { MAX_AUDIO_TITLE } from '@/helpers/content/post-audios'
import { formatDuration } from '@/services/media/media-post'
import { formatFileSize } from '@/services/video-uploader/utils/video-formatter'
import type { ComposerAudio } from '@/features/posts/composer/use-composer-audios'
import OrbitButton from '../controls/orbit-button.vue'
import CoverRow from './cover-row.vue'
const { t } = useI18n()
const props = defineProps<{ editor: PostComposer }>()
const emit = defineEmits<{ add: [files: File[]] }>()
const { audios, submitting, isEdit } = props.editor
const { items, full, uploading, cover } = audios
const many = computed(() => items.value.length > 1)
const list = useTemplateRef<HTMLElement>('list')
const add = useTemplateRef<HTMLInputElement>('add')
const { dragIndex, onPointerDown, onHandleKey } = usePointerReorder(
  list,
  (from, to) => {
    if (!submitting.value) audios.move(from, to)
  },
  () => items.value.length
)
function pick(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files?.length) emit('add', Array.from(input.files))
  input.value = ''
}
function status(item: ComposerAudio) {
  if (item.status === 'queued') return t('postComposer.audioQueued')
  if (item.status === 'uploading') return item.percent + '%'
  if (item.status === 'error') return ''
  return formatDuration(item.duration) || (item.size ? formatFileSize(item.size) : '')
}
</script>
<template>
  <div class="box" data-testid="composer-audios">
    <div ref="list">
      <div
        v-for="(item, i) in items"
        :key="item.id"
        class="row track"
        :data-active="dragIndex === i"
      >
        <template v-if="many">
          <OrbitButton
            class="grip"
            variant="ghost"
            :icon-label="t('collections.editor.move', { n: i + 1 })"
            :disabled="submitting"
            @pointerdown="!submitting && onPointerDown($event, i)"
            @keydown="onHandleKey($event, i)"
            ><GripVertical :size="17"
          /></OrbitButton>
          <input
            :value="item.title"
            :maxlength="MAX_AUDIO_TITLE"
            :aria-label="t('postComposer.audioPartTitle', { n: i + 1 })"
            :placeholder="t('media.partN', { n: i + 1 })"
            :disabled="submitting"
            @input="audios.rename(item.id, ($event.target as HTMLInputElement).value)"
          />
        </template>
        <template v-else
          ><Music :size="17" /><span>{{
            item.title || t('postComposer.audioAttached')
          }}</span></template
        >
        <small>{{ status(item) }}</small>
        <OrbitButton
          v-if="item.status === 'error'"
          variant="soft"
          :disabled="submitting"
          @click="audios.retry(item.id)"
          >{{ t('postComposer.videoRetry') }}</OrbitButton
        >
        <OrbitButton
          v-if="!isEdit || many"
          variant="ghost"
          :icon-label="t('postComposer.audioRemove', { title: item.title || i + 1 })"
          :disabled="submitting"
          @click="audios.remove(item.id)"
          ><X :size="18"
        /></OrbitButton>
        <progress
          v-if="item.status === 'uploading'"
          :value="item.percent"
          max="100"
          :aria-label="t('postComposer.videoUploading', { percent: item.percent })"
        />
        <small role="alert" v-if="item.error">{{ item.error }}</small>
      </div>
    </div>
    <div class="row" v-if="!full">
      <input
        hidden
        ref="add"
        type="file"
        multiple
        :accept="AUDIO_ACCEPT"
        :disabled="submitting"
        @change="pick"
      />
      <OrbitButton variant="ghost" :disabled="submitting" @click="add?.click()"
        ><Plus :size="17" />{{ t('postComposer.audioAdd') }}</OrbitButton
      >
    </div>
    <small v-if="uploading">{{ t('postComposer.videoKeepOpen') }}</small>
    <CoverRow
      v-if="cover"
      :media="null"
      :cover="cover.state"
      :disabled="submitting"
      @pick="audios.setCover"
      @retry="audios.retryCover"
    />
    <small v-if="many">{{ t('postComposer.audiosLegacyHint') }}</small>
  </div>
</template>

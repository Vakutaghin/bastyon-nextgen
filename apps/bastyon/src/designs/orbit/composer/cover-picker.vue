<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { ImagePlus } from '@lucide/vue'
import { useTorMedia } from '@/composables/use-tor-media'
import { formatDuration } from '@/services/video-uploader/utils/video-formatter'
import {
  useCoverPicker,
  type CoverPickerProps,
  type CoverPickerEvents,
} from '@/features/media/use-cover-picker'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Cover } from './media.styled'
const props = defineProps<CoverPickerProps>()
const emit = defineEmits<CoverPickerEvents>()
const { t } = useI18n()
const file = useTemplateRef<HTMLInputElement>('file')
const { imageBlocked } = useTorMedia()
const {
  previewUrl,
  scrubbing,
  sourceText,
  hintText,
  emptyText,
  duration,
  frames,
  STEP,
  time,
  capturing,
  unsupported,
  statusText,
  statusError,
  onPickImage,
  onScrub,
  onPickFrame,
} = useCoverPicker(props, emit)
</script>
<template>
  <SC_Cover>
    <small>{{ hintText }}</small>
    <strong>{{ sourceText }}</strong>
    <section>
      <video
        v-if="previewUrl"
        v-show="scrubbing"
        ref="previewRef"
        :src="previewUrl"
        crossorigin="anonymous"
        muted
        playsinline
        preload="auto"
        aria-hidden="true"
      />
      <img
        v-if="cover.url && (!imageBlocked || cover.url.startsWith('blob:'))"
        v-show="!scrubbing"
        :src="cover.url"
        :alt="t('videoCover.title')"
        referrerpolicy="no-referrer"
      />
      <small v-else-if="!scrubbing">{{ emptyText }}</small>
    </section>
    <template v-if="!cover.audio && duration > 0">
      <div>
        <span v-for="(frame, i) in frames" :key="i"><img v-if="frame" :src="frame" alt="" /></span>
      </div>
      <input
        type="range"
        min="0"
        :max="duration"
        :step="STEP"
        :value="time"
        :disabled="disabled || capturing"
        :aria-label="t('videoCover.frameLabel')"
        :aria-valuetext="formatDuration(time)"
        @input="onScrub"
        @change="onPickFrame"
      />
    </template>
    <small v-else-if="!cover.audio && unsupported">{{
      noFramesText || t('videoCover.noFrames')
    }}</small>
    <input
      hidden
      type="file"
      ref="file"
      accept="image/jpeg,image/png,image/webp"
      :disabled="disabled"
      @change="onPickImage"
    />
    <OrbitButton variant="soft" :disabled="disabled" @click="file?.click()"
      ><ImagePlus :size="18" />{{ t('videoCover.uploadImage') }}</OrbitButton
    >
    <small :role="statusError ? 'alert' : 'status'">{{ statusText }}</small>
    <OrbitButton
      v-if="cover.status === 'error'"
      variant="soft"
      :disabled="disabled"
      @click="emit('retry')"
      >{{ t('videoCover.retry') }}</OrbitButton
    >
  </SC_Cover>
</template>

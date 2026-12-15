<template>
  <SC_Cover>
    <!-- Обложка видео: по умолчанию первый кадр. Ползунок по ленте кадров
         показывает кадр прямо в превью, отпустили — он стал обложкой. Или своя
         картинка: обрежется под формат ролика. У звука кадров нет: своя
         картинка или та, что сделает видеосервер. В «Медиастудии» (mode
         edit) кадры берутся из файла ролика на видеосервере. -->
    <SC_CoverHead>
      <SC_CoverTitle>{{ t('videoCover.title') }}</SC_CoverTitle>
      <Tooltip :title="hintText" :trigger="['hover', 'focus', 'click']" placement="top">
        <SC_InfoButton type="button" :aria-label="t('videoCover.hintLabel')">
          <InfoCircleOutlined />
        </SC_InfoButton>
      </Tooltip>
      <SC_CoverSource>{{ sourceText }}</SC_CoverSource>
    </SC_CoverHead>

    <SC_Stage>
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
      <img v-if="cover.url" v-show="!scrubbing" :src="cover.url" :alt="t('videoCover.title')" />
      <SC_StageEmpty v-else-if="!scrubbing">{{ emptyText }}</SC_StageEmpty>
    </SC_Stage>

    <SC_Strip v-if="!cover.audio && duration > 0">
      <SC_StripFrames aria-hidden="true">
        <SC_StripFrame v-for="(frame, index) in frames" :key="index">
          <img v-if="frame" :src="frame" alt="" />
        </SC_StripFrame>
      </SC_StripFrames>
      <input
        type="range"
        min="0"
        :max="duration"
        :step="STEP"
        :value="time"
        :disabled="disabled || capturing"
        :aria-label="t('videoCover.frameLabel')"
        :aria-valuetext="formatDuration(time)"
        data-testid="video-cover-range"
        @input="onScrub"
        @change="onPickFrame"
      />
    </SC_Strip>
    <SC_CoverNote v-else-if="!cover.audio && unsupported">{{
      noFramesText || t('videoCover.noFrames')
    }}</SC_CoverNote>

    <SC_CoverActions>
      <SC_CoverButton :class="{ disabled }">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          :disabled="disabled"
          @change="onPickImage"
        />
        <PictureOutlined />
        {{ t('videoCover.uploadImage') }}
      </SC_CoverButton>
      <SC_CoverStatus role="status" :class="{ error: !!statusError }">{{
        statusText
      }}</SC_CoverStatus>
      <SC_CoverLink
        v-if="cover.status === 'error'"
        type="button"
        :disabled="disabled"
        @click="emit('retry')"
      >
        {{ t('videoCover.retry') }}
      </SC_CoverLink>
    </SC_CoverActions>
  </SC_Cover>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Tooltip from '@/components/tooltip'
import { InfoCircleOutlined, PictureOutlined } from '@/components/icons'
import {
  SC_Cover,
  SC_CoverActions,
  SC_CoverButton,
  SC_CoverHead,
  SC_CoverLink,
  SC_CoverNote,
  SC_CoverSource,
  SC_CoverStatus,
  SC_CoverTitle,
  SC_InfoButton,
  SC_Stage,
  SC_StageEmpty,
  SC_Strip,
  SC_StripFrame,
  SC_StripFrames,
} from './video-cover-picker.styled'
import { formatDuration } from '@/services/video-uploader/utils/video-formatter'
import {
  useCoverPicker,
  type CoverPickerProps,
  type CoverPickerEvents,
} from '@/features/media/use-cover-picker'

const props = defineProps<CoverPickerProps>()
const emit = defineEmits<CoverPickerEvents>()
const { t } = useI18n()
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

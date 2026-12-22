<template>
  <SC_Progress
    ref="rootRef"
    data-player-control
    role="slider"
    :aria-label="t('videoPlayer.seekSlider')"
    aria-valuemin="0"
    :aria-valuemax="Math.round(duration)"
    :aria-valuenow="Math.floor(currentTime)"
    :aria-valuetext="`${formatTime(currentTime)} / ${formatTime(duration)}`"
    :class="{ visible, mini, hover: hoverX !== null, dragging: dragX !== null }"
    :style="positions"
    @pointerdown="onPointerDown"
    @pointermove="onHover"
    @pointerleave="hoverX = null"
  >
    <SC_ProgressTrack>
      <SC_ProgressLoaded />
      <SC_ProgressHoverFill v-if="!touch && hoverX !== null && dragX === null" />
      <SC_ProgressPlayed />
      <SC_ChapterGap v-for="(pos, i) in chapterMarkers" :key="i" :style="{ left: `${pos}%` }" />
    </SC_ProgressTrack>
    <SC_Scrubber />
    <SC_ProgressTooltip v-if="tooltip" ref="tipRef">
      <span v-if="tooltip.chapter">{{ tooltip.chapter }}</span>
      {{ tooltip.time }}
    </SC_ProgressTooltip>
  </SC_Progress>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  usePlayerTimeline,
  type TimelineProps,
} from '@/features/media/player/composables/use-player-timeline'
import {
  SC_Progress,
  SC_ProgressTrack,
  SC_ProgressLoaded,
  SC_ProgressHoverFill,
  SC_ProgressPlayed,
  SC_ChapterGap,
  SC_Scrubber,
  SC_ProgressTooltip,
} from '../styled'

const props = defineProps<TimelineProps>()
const emit = defineEmits<{
  /** Нажатие на полосу: перемотку и перетаскивание ведёт use-video-progress. */
  (e: 'seek-start', event: PointerEvent): void
}>()

const { t } = useI18n()

const { hoverX, dragX, positions, tooltip, onPointerDown, onHover } = usePlayerTimeline(
  props,
  (event) => emit('seek-start', event)
)
</script>

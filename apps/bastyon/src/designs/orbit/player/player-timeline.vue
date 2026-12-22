<script setup lang="ts">
import { useCssVars } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePlayerTimeline } from '@/features/media/player/composables/use-player-timeline'
import type { Player } from './use-player'
import { SC_Timeline } from './timeline.styled'

const { t } = useI18n()
const props = defineProps<{ player: Player; visible: boolean }>()
const p = props.player
const { hoverX, dragX, positions, tooltip, onPointerDown, onHover } = usePlayerTimeline(
  {
    get touch() {
      return p.touchUi
    },
    get progress() {
      return p.progress
    },
    get buffered() {
      return p.bufferedWidth
    },
    get duration() {
      return p.duration
    },
    get chapters() {
      return p.chapters
    },
    formatTime: p.formatTime,
  },
  p.handleSeekStart
)
useCssVars(() =>
  Object.fromEntries(Object.entries(positions.value).map(([k, v]) => [k.slice(2), v]))
)
</script>
<template>
  <SC_Timeline
    ref="rootRef"
    role="slider"
    data-player-control
    :aria-label="t('videoPlayer.seekSlider')"
    aria-valuemin="0"
    :aria-valuemax="Math.round(p.duration)"
    :aria-valuenow="Math.floor(p.currentTime)"
    :aria-valuetext="p.formatTime(p.currentTime) + ' / ' + p.formatTime(p.duration)"
    :class="{ visible, mini: p.touchUi && !visible && !p.isFullscreen, dragging: dragX !== null }"
    @pointerdown="onPointerDown"
    @pointermove="onHover"
    @pointerleave="hoverX = null"
  >
    <div class="track">
      <i class="buffer" />
      <i v-if="hoverX !== null && !p.touchUi" class="hover" />
      <i class="played" />
      <svg v-if="p.chapterMarkers.length" width="100%" height="100%" aria-hidden="true">
        <rect v-for="pos in p.chapterMarkers" :key="pos" :x="pos + '%'" width="3" height="100%" />
      </svg>
    </div>
    <b />
    <span v-if="tooltip" ref="tipRef">{{ tooltip.chapter }} {{ tooltip.time }}</span>
  </SC_Timeline>
</template>

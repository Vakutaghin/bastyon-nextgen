<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ArrowLeft, Bookmark, Pause, Play, RotateCcw } from '@lucide/vue'
import type { Film } from './use-library'
import { useTvPlayer } from './use-tv-player'
const props = defineProps<{ film: Film; saved: boolean }>()
const emit = defineEmits<{ toggle: []; watched: []; close: [] }>()
const { t } = useI18n()
const { toggle, visible, reveal, error, session } = useTvPlayer(props.film)
const { isPlaying, isEnded, showSpinner, progressState } = session
const { currentTime, duration, formatTime } = progressState
</script>
<template>
  <div
    ref="videoContainer"
    class="player"
    role="dialog"
    aria-modal="true"
    :aria-label="film.title"
    @mousemove="reveal"
  >
    <video
      ref="videoElement"
      poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
      playsinline
      crossorigin="anonymous"
      preload="none"
      @loadedmetadata="session.onMetadata"
      @playing.once="emit('watched')"
      @click="toggle"
    />
    <div v-if="error || showSpinner" class="notice" role="status">
      {{ t(error ? 'tv.failed' : 'tv.loading') }}
    </div>
    <div class="controls" :class="{ faded: !visible && isPlaying && !error }">
      <div class="bar">
        <button ref="back" :aria-label="t('tv.back')" @click="emit('close')"><ArrowLeft /></button>
        <strong>{{ film.title || t('videoPlayer.defaultTitle') }}</strong>
        <button
          ref="bookmark"
          :aria-pressed="saved"
          :aria-label="t(saved ? 'tv.remove' : 'tv.add')"
          @click="emit('toggle')"
        >
          <Bookmark :fill="saved ? 'currentColor' : 'none'" />
        </button>
      </div>
      <div class="bar">
        <button ref="main" class="primary" @click="toggle">
          <RotateCcw v-if="error || isEnded" /><Pause v-else-if="isPlaying" /><Play v-else />
          {{
            t(
              error
                ? 'tv.retry'
                : isEnded
                  ? 'videoPlayer.replay'
                  : isPlaying
                    ? 'videoPlayer.pause'
                    : 'videoPlayer.play'
            )
          }}
        </button>
        <span>{{ formatTime(currentTime) }}</span>
        <progress :value="currentTime" :max="duration || 1" />
        <span>{{ formatTime(duration) }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useTemplateRef } from 'vue'
import ListeningTools from '@/ui/listening/listening-tools.vue'
import { useI18n } from 'vue-i18n'
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import {
  Play,
  Maximize,
  Minimize,
  Settings,
  PictureInPicture2,
  X,
  Copy,
  RotateCw,
} from '@lucide/vue'
import { playerDefaults, type VideoPlayerProps } from '@/features/media/player/player-props'
import { LINUX_CODEC_COMMAND } from '@/features/media/player/services/codec-support'
import OrbitLoader from '../loader/orbit-loader.vue'
import AudioWave from './audio-wave.vue'
import SourceBadge from './source-badge.vue'
import PlayerMenu from './player-menu.vue'
import PlayerTimeline from './player-timeline.vue'
import { SC_Player } from './styled'
import { indicators, usePlayer } from './use-player'

defineOptions({ inheritAttrs: false })
const listening = useTemplateRef<InstanceType<typeof ListeningTools>>('listening')
const props = withDefaults(defineProps<VideoPlayerProps>(), playerDefaults)
const emit = defineEmits<{ ended: []; play: [] }>()
const { t } = useI18n()
const prefs = useAppPreferencesStore()
const {
  player: p,
  controls,
  action,
  sound,
  stats,
  volume,
  compact,
} = usePlayer(props, () => emit('ended'))
defineExpose({ seekTo: p.seekTo })
</script>

<template>
  <SC_Player
    ref="videoContainer"
    data-testid="orbit-player"
    tabindex="0"
    v-bind="$attrs"
    :class="{
      compact,
      wide: p.isFullscreen,
      'controls-pinned': p.pinnedControls,
      portrait: p.isPortrait,
      touch: p.touchUi,
      quiet: p.shouldHideCursor,
      pointer: p.pointerMode,
    }"
    @mouseenter="p.handleMouseEnter"
    @mouseleave="p.handleMouseLeave"
    @mousemove="p.handleMouseMove"
    @click="p.handleContainerClick"
    @pointerdown.capture="p.handlePointerDownCapture"
    @pointerdown="p.touch.onPointerDown"
    @pointermove="p.touch.onPointerMove"
    @pointerup="p.touch.onPointerUp"
    @pointercancel="p.touch.onPointerCancel"
    @contextmenu="p.handleContextMenu"
    @keydown.tab="p.pointerMode = false"
    @focusout="p.handleFocusOut"
  >
    <video
      ref="videoElement"
      playsinline
      preload="none"
      crossorigin="anonymous"
      @play="emit('play')"
      @loadedmetadata="p.handleVideoMetadata"
    >
      <track
        v-for="(tr, i) in p.subtitleTracks"
        :key="tr.language || i"
        kind="subtitles"
        :src="tr.src"
        :srclang="tr.language"
        :label="tr.label"
        :default="i === 0"
      />
    </video>
    <template v-if="p.showThumbnail">
      <img class="haze" :src="p.thumbnailUrl ?? undefined" alt="" />
      <img
        class="cover"
        :src="p.thumbnailUrl ?? undefined"
        alt=""
        @load="p.handleThumbnailLoad"
        @error="p.handleThumbnailError"
      />
      <div v-if="!p.isThumbnailLoaded" class="pending" />
    </template>
    <AudioWave
      v-if="isAudio && p.isInitialized && !p.error"
      :video="p.domVideoElement"
      :playing="p.isPlaying"
    />
    <div v-if="p.showSpinner" class="loading"><OrbitLoader /></div>
    <div v-if="p.error" data-player-control class="message" role="alert" @click.stop>
      <strong>{{ p.error }}</strong>
      <template v-if="p.codecMissing === 'linux'">
        <code data-testid="video-codec-command">{{ LINUX_CODEC_COMMAND }}</code>
        <button type="button" @click="p.copyCodecCommand">
          <Copy :size="16" />{{ t('videoMsg.copyCommand') }}
        </button>
      </template>
      <button v-else-if="!p.codecMissing" type="button" @click="p.retry()">
        <RotateCw :size="16" />{{ t('videoMsg.retry') }}
      </button>
    </div>
    <div v-else-if="p.torNoticeVisible" data-player-control class="message" @click.stop>
      <strong>{{ t('torMedia.videoBypassTitle') }}</strong>
      <span>{{ t('torMedia.videoBypassBody') }}</span>
      <div>
        <button type="button" @click="p.acceptTorBypass">{{ t('torMedia.videoBypassOk') }}</button>
        <button type="button" @click="p.torNoticeVisible = false">{{ t('common.cancel') }}</button>
      </div>
    </div>
    <button
      v-else-if="!p.isInitialized && !p.isLoading"
      class="start"
      data-player-control
      type="button"
      :aria-label="t('videoPlayer.play')"
      @click.stop="p.togglePlay()"
    >
      <Play :size="27" fill="currentColor" />
    </button>
    <template v-else-if="p.isInitialized && !p.isLoading">
      <div v-if="p.bezel.icon" class="feedback">
        <component :is="indicators[p.bezel.icon]" :size="28" />
      </div>
      <span v-if="p.pillText" class="pill">{{ p.pillText }}</span>
      <span v-if="p.seekIndicator" class="skip" :class="p.seekIndicator.side">{{
        t('videoPlayer.seekSeconds', p.seekIndicator.seconds)
      }}</span>
      <div class="panel" :class="{ visible: controls || p.pinnedControls }">
        <SourceBadge v-if="controls && prefs.showVideoSource" :traffic="p.traffic" @open="stats" />
        <button
          v-if="p.touchUi && (!p.pinnedControls || controls)"
          type="button"
          data-player-control
          class="start"
          :aria-label="p.playTip"
          @click.stop="p.handleTouchPlay"
        >
          <component :is="action" :size="25" />
        </button>
        <div class="row" data-player-control @click.stop>
          <button
            v-if="!p.touchUi"
            type="button"
            :aria-label="p.playTip"
            :title="p.playTip"
            @click="p.togglePlay(true)"
          >
            <component :is="action" :size="20" />
          </button>
          <button type="button" :aria-label="p.muteTip" :title="p.muteTip" @click="p.toggleMute">
            <component :is="sound" :size="20" />
          </button>
          <input
            v-if="!p.touchUi"
            type="range"
            :aria-label="t('videoPlayer.volume')"
            :value="Math.round(p.volume * 100)"
            @input="volume"
            @keydown.stop
          />
          <time>
            <button
              v-if="isAudio && audioId"
              type="button"
              class="jump-time"
              :aria-label="t('listening.jump')"
              @click.stop="listening?.show()"
            >
              {{ p.formatTime(p.currentTime) }} / {{ p.formatTime(p.duration) }}
            </button>
            <template v-else
              >{{ p.formatTime(p.currentTime) }} / {{ p.formatTime(p.duration) }}</template
            >
          </time>
          <span class="chapter" :title="p.activeChapter?.label">{{ p.activeChapter?.label }}</span>
          <button
            type="button"
            data-settings-toggle
            :aria-expanded="p.isQualityMenuOpen"
            :aria-label="t('videoPlayer.settings')"
            :title="t('videoPlayer.settings')"
            @click="p.toggleQualityMenu"
          >
            <Settings :size="20" />
          </button>
          <button
            v-if="!isAudio && p.isPipSupported && !p.touchUi"
            type="button"
            :aria-pressed="p.isPip"
            :aria-label="t('videoPlayer.pip')"
            :title="t('videoPlayer.pip') + ' (i)'"
            @click="p.togglePip"
          >
            <PictureInPicture2 :size="20" />
          </button>
          <button
            v-if="!isAudio"
            type="button"
            :aria-label="p.fullscreenTip"
            :title="p.fullscreenTip"
            @click="p.touchUi ? p.handleTouchFullscreen() : p.toggleFullscreen()"
          >
            <component :is="p.isFullscreen ? Minimize : Maximize" :size="20" />
          </button>
        </div>
      </div>
      <PlayerTimeline :player="p" :visible="controls || p.pinnedControls" />
      <PlayerMenu :player="p" :compact="compact" @volume="volume" />
    </template>
    <div v-if="p.showHotkeysHelp" data-player-control class="message help" @click.stop>
      <button type="button" :aria-label="t('videoPlayer.close')" @click="p.toggleHotkeysHelp">
        <X :size="18" />
      </button>
      <strong>{{ t('videoPlayer.hotkeysTitle') }}</strong>
      <div v-for="item in p.hotkeysList" :key="item.key">
        <kbd>{{ item.key }}</kbd> {{ t(item.labelKey) }}
      </div>
    </div>
  </SC_Player>
  <ListeningTools
    ref="listening"
    v-if="isAudio && audioId"
    :id="audioId"
    :duration="p.duration"
    :position="p.currentTime"
    :playing="p.isPlaying"
    :chapters="props.chapters"
    :timer="p.sleep"
    @seek="p.seekTo"
  />
</template>

<template>
  <!-- «Пульс» пуска, паузы и громкости в центре. -->
  <SC_Bezel v-if="bezel.icon" :key="bezel.key">
    <component :is="BEZEL_ICONS[bezel.icon]" />
  </SC_Bezel>

  <!-- Плашка сверху: громкость, скорость, 2× при удержании. -->
  <SC_TopPill v-if="pillText">
    <span>{{ pillText }}</span>
    <template v-if="touchHolding"> <SeekArrowIcon /><SeekArrowIcon /> </template>
  </SC_TopPill>

  <!-- Волна перемотки у края: касания на телефоне, стрелки и J/L на компьютере. -->
  <SC_SeekRipple v-if="seekIndicator" :class="seekIndicator.side">
    <SC_SeekArrows> <SeekArrowIcon /><SeekArrowIcon /><SeekArrowIcon /> </SC_SeekArrows>
    <span>{{ t('videoPlayer.seekSeconds', seekIndicator.seconds) }}</span>
  </SC_SeekRipple>

  <!-- Телефон: затемнение, пуск в центре, настройки наверху, время и экран внизу. -->
  <template v-if="touchUi">
    <SC_TouchScrim :class="{ visible: touchChromeVisible }" />
    <SC_TouchLayer :class="{ visible: touchChromeVisible }">
      <SC_TouchCenterButton
        type="button"
        data-player-control
        :aria-label="playTip"
        @click.stop="handleTouchPlay"
      >
        <ReplayIcon v-if="isEnded" />
        <PlayIcon v-else-if="!isPlaying" />
        <PauseIcon v-else />
      </SC_TouchCenterButton>
      <SC_TouchTopBar>
        <SC_TouchButton
          type="button"
          data-player-control
          data-settings-toggle
          :aria-label="t('videoPlayer.settings')"
          :aria-expanded="isQualityMenuOpen"
          @click.stop="toggleQualityMenu"
        >
          <SettingsIcon />
        </SC_TouchButton>
      </SC_TouchTopBar>
    </SC_TouchLayer>
    <SC_TouchLayer :class="{ visible: pinnedControls || touchChromeVisible }">
      <SC_TouchBottomBar>
        <SC_TimeDisplay>
          <button
            v-if="canJump"
            type="button"
            class="jump-time"
            :aria-label="t('listening.jump')"
            @click.stop="emit('jump')"
          >
            {{ formatTime(currentTime) }} / {{ formatTime(duration) }}
          </button>
          <template v-else>{{ formatTime(currentTime) }} / {{ formatTime(duration) }}</template>
        </SC_TimeDisplay>
        <SC_TouchButton
          v-if="!isAudio"
          type="button"
          data-player-control
          :aria-label="fullscreenTip"
          @click.stop="handleTouchFullscreen"
        >
          <FullscreenExitIcon v-if="isFullscreen" />
          <FullscreenIcon v-else />
        </SC_TouchButton>
      </SC_TouchBottomBar>
    </SC_TouchLayer>
  </template>

  <!-- Компьютер: затемнение снизу и ряд кнопок. -->
  <template v-else>
    <SC_GradientBottom v-if="!pinnedControls" :class="{ visible: desktopChromeVisible }" />
    <SC_ControlsRow :class="{ visible: desktopChromeVisible }" data-player-control @click.stop>
      <SC_ControlsGroup>
        <SC_PlayerButton
          type="button"
          class="tip-start"
          :data-tip="playTip"
          :aria-label="playTip"
          @click.stop="togglePlay(true)"
        >
          <ReplayIcon v-if="isEnded" />
          <PlayIcon v-else-if="!isPlaying" />
          <PauseIcon v-else />
        </SC_PlayerButton>

        <SC_VolumeArea class="volume-area" :class="{ dragging: isDraggingVolume }">
          <SC_PlayerButton
            type="button"
            class="tip-start"
            :data-tip="muteTip"
            :aria-label="muteTip"
            @click.stop="toggleMute"
          >
            <VolumeOffIcon v-if="volume === 0" />
            <VolumeDownIcon v-else-if="volume < 0.5" />
            <VolumeUpIcon v-else />
          </SC_PlayerButton>
          <SC_VolumePanel>
            <SC_VolumeHit
              role="slider"
              :aria-label="t('videoPlayer.volume')"
              aria-valuemin="0"
              aria-valuemax="100"
              :aria-valuenow="Math.round(volume * 100)"
              @mousedown.stop="handleVolumeMouseDown"
              @click.stop="handleVolumeClick"
            >
              <SC_VolumeTrack>
                <SC_VolumeFill />
                <SC_VolumeKnob />
              </SC_VolumeTrack>
            </SC_VolumeHit>
          </SC_VolumePanel>
        </SC_VolumeArea>

        <SC_TimeDisplay>
          <button
            v-if="canJump"
            type="button"
            class="jump-time"
            :aria-label="t('listening.jump')"
            @click.stop="emit('jump')"
          >
            {{ formatTime(currentTime) }} / {{ formatTime(duration) }}
          </button>
          <template v-else>{{ formatTime(currentTime) }} / {{ formatTime(duration) }}</template>
        </SC_TimeDisplay>

        <SC_ChapterTitle v-if="activeChapter" :title="activeChapter.label">
          <span>{{ activeChapter.label }}</span>
        </SC_ChapterTitle>
      </SC_ControlsGroup>

      <SC_ControlsGroup>
        <SC_PlayerButton
          type="button"
          data-settings-toggle
          class="tip-end"
          :class="{ open: isQualityMenuOpen }"
          :data-tip="t('videoPlayer.settings')"
          :aria-label="t('videoPlayer.settings')"
          :aria-expanded="isQualityMenuOpen"
          @click.stop="toggleQualityMenu"
        >
          <SettingsIcon />
        </SC_PlayerButton>

        <SC_PlayerButton
          v-if="!isAudio && isPipSupported"
          type="button"
          class="tip-end"
          :data-tip="`${t('videoPlayer.pip')} (i)`"
          :aria-label="t('videoPlayer.pip')"
          :aria-pressed="isPip"
          @click.stop="togglePip"
        >
          <PipIcon />
        </SC_PlayerButton>

        <SC_PlayerButton
          v-if="!isAudio"
          type="button"
          class="tip-end"
          :data-tip="fullscreenTip"
          :aria-label="fullscreenTip"
          @click.stop="toggleFullscreen"
        >
          <FullscreenExitIcon v-if="isFullscreen" />
          <FullscreenIcon v-else />
        </SC_PlayerButton>
      </SC_ControlsGroup>
    </SC_ControlsRow>
  </template>

  <PlayerProgress
    :visible="pinnedControls || (touchUi ? touchChromeVisible : desktopChromeVisible)"
    :mini="touchUi && !pinnedControls && !touchChromeVisible && !isFullscreen"
    :touch="touchUi"
    :progress="progress"
    :buffered="bufferedWidth"
    :duration="duration"
    :current-time="currentTime"
    :chapter-markers="chapterMarkers"
    :chapters="chapters"
    :format-time="formatTime"
    @seek-start="handleSeekStart"
  />

  <PlayerSettings
    :traffic="traffic"
    :open="isQualityMenuOpen"
    :touch="touchUi"
    :fullscreen="isFullscreen"
    :screen="currentMenuScreen"
    :quality-levels="availableQualityLevels"
    :current-quality="currentQualityLevel"
    :auto-quality="isAutoQuality"
    :quality-label="getCurrentQualityLabel"
    :rates="availablePlaybackRates"
    :current-rate="playbackRate"
    :player-root="containerElement"
    @screen="handleMenuScreen"
    @quality="setQualityLevel"
    @rate="handleSelectRate"
    @close="closeQualityMenu"
  />
</template>
<script setup lang="ts">
import type { Component } from 'vue'
import type { VideoPlayer } from '@/features/media/player/use-video-player'
import type { BezelIcon } from '@/features/media/player/composables/use-video-notifications'
import { useI18n } from 'vue-i18n'
import PlayerProgress from './player-progress.vue'
import PlayerSettings from './player-settings.vue'
import {
  FullscreenExitIcon,
  FullscreenIcon,
  PauseIcon,
  PipIcon,
  PlayIcon,
  ReplayIcon,
  SeekArrowIcon,
  SettingsIcon,
  VolumeDownIcon,
  VolumeOffIcon,
  VolumeUpIcon,
} from './player-icons'
import {
  SC_Bezel,
  SC_TopPill,
  SC_SeekRipple,
  SC_SeekArrows,
  SC_TouchScrim,
  SC_TouchLayer,
  SC_TouchCenterButton,
  SC_TouchTopBar,
  SC_TouchBottomBar,
  SC_TouchButton,
  SC_GradientBottom,
  SC_ControlsRow,
  SC_ControlsGroup,
  SC_PlayerButton,
  SC_TimeDisplay,
  SC_ChapterTitle,
  SC_VolumeArea,
  SC_VolumePanel,
  SC_VolumeHit,
  SC_VolumeTrack,
  SC_VolumeFill,
  SC_VolumeKnob,
} from '../styled'
const BEZEL_ICONS: Record<BezelIcon, Component> = {
  play: PlayIcon,
  pause: PauseIcon,
  volumeUp: VolumeUpIcon,
  volumeDown: VolumeDownIcon,
  volumeOff: VolumeOffIcon,
}

const props = defineProps<{ player: VideoPlayer; isAudio: boolean; canJump?: boolean }>()
const emit = defineEmits<{ jump: [] }>()
const { t } = useI18n()
const {
  containerElement,
  isPlaying,
  isEnded,
  isFullscreen,
  toggleFullscreen,
  isPip,
  isPipSupported,
  togglePip,
  isQualityMenuOpen,
  currentMenuScreen,
  closeQualityMenu,
  toggleQualityMenu,
  getCurrentQualityLabel,
  traffic,
  availableQualityLevels,
  currentQualityLevel,
  isAutoQuality,
  setQualityLevel,
  handleMenuScreen,
  availablePlaybackRates,
  playbackRate,
  handleSelectRate,
  currentTime,
  duration,
  progress,
  bufferedWidth,
  formatTime,
  chapters,
  activeChapter,
  chapterMarkers,
  handleSeekStart,
  volume,
  isDraggingVolume,
  handleVolumeMouseDown,
  handleVolumeClick,
  toggleMute,
  touchUi,
  touchHolding,
  pinnedControls,
  touchChromeVisible,
  desktopChromeVisible,
  handleTouchPlay,
  handleTouchFullscreen,
  playTip,
  muteTip,
  fullscreenTip,
  togglePlay,
  bezel,
  pillText,
  seekIndicator,
} = props.player
</script>

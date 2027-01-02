<template>
  <!-- Плеер — как у YouTube: на компьютере панель внизу, клик — пауза, двойной —
       весь экран; на телефоне касание показывает панель, двойное касание сбоку
       перематывает, удержание — 2× (use-touch-controls). -->
  <SC_VideoContainer
    ref="videoContainer"
    tabindex="0"
    v-bind="$attrs"
    :class="{
      'controls-pinned': player.pinnedControls.value,
      'hide-cursor': shouldHideCursor,
      'is-fullscreen': isFullscreen,
      'pointer-mode': pointerMode,
      'touch-ui': touchUi,
      'menu-open': isQualityMenuOpen,
      'is-portrait': isPortrait,
    }"
    @mouseenter="handleMouseEnter"
    @mouseleave="handleMouseLeave"
    @mousemove="handleMouseMove"
    @click="handleContainerClick"
    @pointerdown.capture="handlePointerDownCapture"
    @pointerdown="touch.onPointerDown"
    @pointermove="touch.onPointerMove"
    @pointerup="touch.onPointerUp"
    @pointercancel="touch.onPointerCancel"
    @contextmenu="handleContextMenu"
    @keydown.tab="pointerMode = false"
    @focusout="handleFocusOut"
  >
    <SC_VideoWrapper>
      <!-- Заглушка, пока грузится превью; нет превью на экране — нет и её. -->
      <SC_VideoSkeleton v-if="showThumbnail && !isThumbnailLoaded" />

      <!-- Размытый фон из превью (cover) — заполняет пустое пространство под основной превьюшкой -->
      <SC_VideoThumbnailBackdrop
        v-if="showThumbnail"
        :src="thumbnailUrl ?? undefined"
        alt=""
        aria-hidden="true"
      />

      <!-- Превьюшка видео до инициализации или если это аудио -->
      <SC_VideoThumbnail
        v-if="showThumbnail"
        :src="thumbnailUrl ?? undefined"
        alt=""
        @load="handleThumbnailLoad"
        @error="handleThumbnailError"
      />

      <AudioVisualizer
        v-if="isAudio && isInitialized && !error"
        :videoElement="domVideoElement"
        :isPlaying="isPlaying"
      />

      <SC_VideoElement
        ref="videoElement"
        :controls="false"
        :playsinline="true"
        preload="none"
        crossorigin="anonymous"
        @loadedmetadata="handleVideoMetadata"
      >
        <track
          v-for="(tr, i) in subtitleTracks"
          :key="tr.language || i"
          kind="subtitles"
          :src="tr.src"
          :srclang="tr.language"
          :label="tr.label"
          :default="i === 0"
        />
      </SC_VideoElement>
    </SC_VideoWrapper>

    <!-- Загрузка: белое кольцо, как у YouTube (и при первом запуске, и когда
         ролик ждёт данные). -->
    <SC_Spinner v-if="showSpinner" />

    <!-- Сообщение об ошибке + кнопка повтора -->
    <SC_VideoError v-if="error" data-player-control @click.stop>
      <p>{{ error }}</p>
      <!-- Не хватает кодека: повтор не поможет — поставить пакет и перезапустить. -->
      <template v-if="codecMissing === 'linux'">
        <SC_VideoCommand data-testid="video-codec-command">{{
          LINUX_CODEC_COMMAND
        }}</SC_VideoCommand>
        <SC_VideoRetryButton type="button" @click.stop="copyCodecCommand">
          <CopyOutlined />
          <span>{{ t('videoMsg.copyCommand') }}</span>
        </SC_VideoRetryButton>
      </template>
      <SC_VideoRetryButton v-else-if="!codecMissing" type="button" @click.stop="retry">
        <ReloadOutlined />
        <span>{{ t('videoMsg.retry') }}</span>
      </SC_VideoRetryButton>
    </SC_VideoError>

    <!-- Под Tor видео идёт напрямую с PeerTube (мимо Tor) — играем только после подтверждения (V21). -->
    <SC_VideoError v-if="torNoticeVisible && !error" data-player-control @click.stop>
      <p>{{ t('torMedia.videoBypassTitle') }}</p>
      <SC_VideoTorBody>{{ t('torMedia.videoBypassBody') }}</SC_VideoTorBody>
      <SC_VideoTorActions>
        <SC_VideoRetryButton type="button" @click.stop="acceptTorBypass">
          <span>{{ t('torMedia.videoBypassOk') }}</span>
        </SC_VideoRetryButton>
        <SC_VideoRetryButton type="button" @click.stop="torNoticeVisible = false">
          <span>{{ t('common.cancel') }}</span>
        </SC_VideoRetryButton>
      </SC_VideoTorActions>
    </SC_VideoError>

    <!-- До первого запуска — большая кнопка пуска в центре. -->
    <SC_BigPlayButton
      v-if="!isInitialized && !isLoading && !error && !torNoticeVisible"
      type="button"
      data-player-control
      :aria-label="t('videoPlayer.play')"
      @click.stop="togglePlay()"
    >
      <PlayIcon />
    </SC_BigPlayButton>

    <template v-if="isInitialized && !isLoading && !error">
      <PlayerControls
        :player="player"
        :is-audio="isAudio"
        :can-jump="!!audioId"
        @jump="listening?.show()"
      />
    </template>

    <!-- Справка по горячим клавишам -->
    <SC_HotkeysHelpOverlay
      v-if="showHotkeysHelp"
      data-player-control
      @click.stop="toggleHotkeysHelp"
    >
      <SC_HotkeysHelpContent @click.stop>
        <SC_HotkeysCloseButton
          type="button"
          :aria-label="t('videoPlayer.close')"
          @click.stop="toggleHotkeysHelp"
        >
          <CloseIcon />
        </SC_HotkeysCloseButton>

        <SC_HotkeysHelpTitle>{{ t('videoPlayer.hotkeysTitle') }}</SC_HotkeysHelpTitle>

        <SC_HotkeysHelpList>
          <SC_HotkeysHelpItem v-for="item in hotkeysList" :key="item.key">
            <SC_HotkeysKey>{{ item.key }}</SC_HotkeysKey>
            <SC_HotkeysDescription>{{ t(item.labelKey) }}</SC_HotkeysDescription>
          </SC_HotkeysHelpItem>
        </SC_HotkeysHelpList>
      </SC_HotkeysHelpContent>
    </SC_HotkeysHelpOverlay>
  </SC_VideoContainer>
  <ListeningTools
    ref="listening"
    v-if="isAudio && audioId"
    :id="audioId"
    :duration="player.duration.value"
    :position="player.currentTime.value"
    :playing="player.isPlaying.value"
    :chapters="props.chapters"
    :timer="player.sleep"
    @seek="player.seekTo"
  />
</template>

<script setup lang="ts">
import { useTemplateRef } from 'vue'
import ListeningTools from '@/ui/listening/listening-tools.vue'
import { useCssVars } from 'vue'
import { useVideoPlayer } from '@/features/media/player/use-video-player'
import { playerDefaults, type VideoPlayerProps } from '@/features/media/player/player-props'
import PlayerControls from './components/player-controls.vue'
import { useI18n } from 'vue-i18n'
import { CopyOutlined, ReloadOutlined } from '@/components/icons'
import { LINUX_CODEC_COMMAND } from '@/features/media/player/services/codec-support'
import AudioVisualizer from './components/audio-visualizer/audio-visualizer.vue'
import { CloseIcon, PlayIcon } from './components/player-icons'
import {
  SC_VideoContainer,
  SC_VideoWrapper,
  SC_VideoElement,
  SC_VideoThumbnailBackdrop,
  SC_VideoThumbnail,
  SC_VideoSkeleton,
  SC_VideoError,
  SC_VideoTorBody,
  SC_VideoTorActions,
  SC_VideoRetryButton,
  SC_VideoCommand,
  SC_Spinner,
  SC_BigPlayButton,
  SC_HotkeysHelpOverlay,
  SC_HotkeysHelpContent,
  SC_HotkeysHelpTitle,
  SC_HotkeysHelpList,
  SC_HotkeysHelpItem,
  SC_HotkeysKey,
  SC_HotkeysDescription,
  SC_HotkeysCloseButton,
} from './styled'

defineOptions({ inheritAttrs: false })
const listening = useTemplateRef<InstanceType<typeof ListeningTools>>('listening')
const props = withDefaults(defineProps<VideoPlayerProps>(), playerDefaults)
const emit = defineEmits<{ ended: [] }>()
const { t } = useI18n()
const player = useVideoPlayer(props, () => emit('ended'))
const {
  domVideoElement,
  frameAspect,
  isPortrait,
  subtitleTracks,
  isThumbnailLoaded,
  thumbnailUrl,
  handleThumbnailLoad,
  handleThumbnailError,

  handleVideoMetadata,
  showThumbnail,
  showSpinner,
  isInitialized,
  isLoading,
  isPlaying,
  error,
  codecMissing,
  torNoticeVisible,
  acceptTorBypass,
  copyCodecCommand,
  retry,
  isFullscreen,
  isQualityMenuOpen,
  seekTo,
  touchUi,
  touch,
  pointerMode,
  shouldHideCursor,
  handleMouseEnter,
  handleMouseMove,
  handleMouseLeave,
  handlePointerDownCapture,
  handleContextMenu,
  handleContainerClick,
  handleFocusOut,
  togglePlay,
  showHotkeysHelp,
  toggleHotkeysHelp,
  hotkeysList,
} = player
useCssVars(() => ({
  'video-aspect': String(frameAspect.value ?? 16 / 9),
  volume: player.volumeWidth.value,
}))
defineExpose({ seekTo })
</script>

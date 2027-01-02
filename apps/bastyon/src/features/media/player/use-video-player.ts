import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import { videoPlayerManager } from '@/services/media/video-player-manager'
import { useVideoHotkeys } from './composables/use-video-hotkeys'
import { CONTROL_SELECTOR, useTouchControls } from './composables/use-touch-controls'
import { useTouchUi } from './composables/use-touch-ui'
import { HOTKEYS_LIST, DOUBLE_CLICK_DELAY } from '@/services/media/video-player-consts'
import { isKeptInPip } from './pip-keeper'

import type { VideoPlayerProps } from './player-props'
import { usePlayerSession } from './use-player-session'
import type { MenuScreen } from './composables/use-video-quality'
import { resolveDomElement } from './composables/utils'

export type VideoPlayer = ReturnType<typeof useVideoPlayer>

export function useVideoPlayer(props: Required<VideoPlayerProps>, onEnded: () => void) {
  const { t } = useI18n()
  const session = usePlayerSession(props, onEnded)
  const {
    videoElement,
    videoContainer,
    getVideoElement,
    playerId,
    isPlaying,
    isEnded,
    initPlayer,
    togglePlay,
    stopVideo,
    resetSession,
    seekBy,
    torNoticeVisible,
  } = session
  const { isFullscreen, toggleFullscreen } = session.fullscreen
  const { isPipSupported, togglePip } = session.pip
  const { showControls, isHovering, showControlsInitially } = session.controls
  const {
    volume,
    isDraggingVolume,
    showVolumeNotification,
    setVolume,
    displayVolumeNotification,
    formatVolumeDisplay,
    toggleMute,
  } = session.volumeState
  const {
    playbackRate,
    showPlaybackRateNotification,
    setPlaybackRate,
    increasePlaybackRate,
    decreasePlaybackRate,
    formatPlaybackRate,
  } = session.rateState
  const { seek: keyboardSeek, flashBezel, triggerSeekNotification } = session.notifications
  const { handleProgressPointerDown } = session.progressState
  const { loadThumbnail } = session.poster
  const {
    isInitialized,
    isLoading,
    error,
    suspendLoad,
    isQualityMenuOpen,
    currentMenuScreen,
    closeQualityMenu,
  } = session.stream
  // === Телефон: касания, как в приложении YouTube ===

  const touchUi = useTouchUi()

  /** Удержание пальца — 2×, отпустили — прежняя скорость. Меню скорости не трогаем. */
  let rateBeforeHold: number | null = null
  function setHoldSpeed(held: boolean): void {
    const video = getVideoElement()
    if (!video) return
    if (held) {
      rateBeforeHold = video.playbackRate
      video.playbackRate = 2
    } else if (rateBeforeHold !== null) {
      video.playbackRate = rateBeforeHold
      rateBeforeHold = null
    }
  }

  const touch = useTouchControls({
    isPlaying,
    isFullscreen,
    isActive: () => touchUi.value && isInitialized.value && !isLoading.value && !error.value,
    seekBy,
    exitFullscreen: () => {
      if (isFullscreen.value) void toggleFullscreen()
    },
    setHoldSpeed,
  })

  /** Удержание пальца: плашка «2x ▸▸». */
  const touchHolding = touch.holding

  const prefs = useAppPreferencesStore()
  const pinnedControls = computed(
    () =>
      prefs.alwaysShowVideoControls &&
      !isFullscreen.value &&
      isInitialized.value &&
      !isLoading.value &&
      !error.value
  )

  const touchChromeVisible = computed<boolean>(
    () => touch.controlsVisible.value || isQualityMenuOpen.value
  )

  function handleTouchPlay(): void {
    togglePlay()
    touch.poke()
  }

  function handleTouchFullscreen(): void {
    void toggleFullscreen()
    touch.poke()
  }

  // === Компьютер: панель как у YouTube ===

  // Панель видна, пока мышь двигается над роликом, пока он на паузе, пока открыто
  // меню или тянут громкость; спряталась, пока ролик идёт, — прячется и курсор.
  const desktopChromeVisible = computed<boolean>(
    () =>
      pinnedControls.value ||
      showControls.value ||
      showControlsInitially.value ||
      !isPlaying.value ||
      isQualityMenuOpen.value ||
      isDraggingVolume.value
  )

  const shouldHideCursor = computed<boolean>(
    () => !touchUi.value && isInitialized.value && isHovering.value && !desktopChromeVisible.value
  )

  const playTip = computed<string>(() => {
    if (isEnded.value) return t('videoPlayer.replay')
    return `${isPlaying.value ? t('videoPlayer.pause') : t('videoPlayer.play')} (k)`
  })
  const muteTip = computed<string>(
    () => `${volume.value === 0 ? t('videoPlayer.unmute') : t('videoPlayer.mute')} (m)`
  )
  const fullscreenTip = computed<string>(
    () =>
      `${isFullscreen.value ? t('videoPlayer.exitFullscreen') : t('videoPlayer.fullscreen')} (f)`
  )

  /** Плашка сверху: 2× при удержании, громкость, скорость. */
  const pillText = computed<string>(() => {
    if (touchHolding.value) return '2x'
    if (showVolumeNotification.value) return formatVolumeDisplay()
    if (showPlaybackRateNotification.value) return formatPlaybackRate(playbackRate.value)
    return ''
  })

  // Громкость клавишами — «пульс» со значком звука, как у YouTube.
  watch(showVolumeNotification, (shown) => {
    if (!shown) return
    flashBezel(volume.value === 0 ? 'volumeOff' : volume.value < 0.5 ? 'volumeDown' : 'volumeUp')
  })

  /** Волна перемотки: касания на телефоне, стрелки и J/L на компьютере. */
  const seekIndicator = computed(() => {
    if (touch.ripple.side) return { side: touch.ripple.side, seconds: touch.ripple.seconds }
    if (keyboardSeek.side) return { side: keyboardSeek.side, seconds: keyboardSeek.seconds }
    return null
  })

  // === Мышь и касания по самому ролику ===

  // Плеером пользуются мышью или пальцем. Тогда фокус без обводки: после клика
  // по ролику любая клавиша включала :focus-visible, и пробел рисовал рамку
  // вокруг плеера. И кнопки плеера, оказавшиеся в фокусе от клика, не забирают
  // пробел себе. С Tab обводка и обычные кнопки возвращаются.
  const pointerMode = ref(false)
  let lastPointerType = ''
  /** Последнее нажатие началось на элементе управления: полосе перемотки, панели, меню. */
  let pressOnControl = false

  function handlePointerDownCapture(event: PointerEvent): void {
    pointerMode.value = true
    lastPointerType = event.pointerType
    pressOnControl = !!(event.target as Element | null)?.closest(CONTROL_SELECTOR)
  }

  // Мышь: клик — пуск и пауза с «пульсом», двойной — весь экран.

  let clickTimer: ReturnType<typeof setTimeout> | undefined
  function cancelClick() {
    clearTimeout(clickTimer)
    clickTimer = undefined
  }
  function handleMouseClick() {
    if (clickTimer !== undefined) {
      cancelClick()
      void toggleFullscreen()
    } else {
      clickTimer = setTimeout(() => {
        clickTimer = undefined
        togglePlay(true)
      }, DOUBLE_CLICK_DELAY)
    }
  }
  function handleContainerClick(event: MouseEvent): void {
    // Щелчок по полосе перемотки или другому элементу управления — их, а не
    // «пауза/пуск». Полоса щелчок не гасит, а если её тянули и отпустили над
    // роликом, щелчок приходит самому плееру: поэтому смотрим, где началось
    // нажатие. Раньше перемотка мышью заодно ставила ролик на паузу или пускала.
    if (pressOnControl || (event.target as Element | null)?.closest(CONTROL_SELECTOR)) return
    // До первого запуска и клик, и касание запускают ролик — как по превью у YouTube.
    if (!isInitialized.value) {
      if (!isLoading.value && !error.value && !torNoticeVisible.value) togglePlay()
      return
    }
    // Касания разбирает use-touch-controls; щелчок за ними — эхо того же касания.
    if (touchUi.value && lastPointerType === 'touch') return
    // Меню открыто — щелчок по ролику только закрывает его, как у YouTube.
    if (isQualityMenuOpen.value) {
      closeQualityMenu()
      return
    }
    handleMouseClick()
  }

  /** Удержание пальца — ускорение, а не меню «Сохранить видео». */
  function handleContextMenu(event: MouseEvent): void {
    if (touchUi.value) event.preventDefault()
  }

  function endTouchSeek() {
    unbindSeek()
    touch.poke()
  }
  function unbindSeek() {
    window.removeEventListener('pointerup', endTouchSeek)
    window.removeEventListener('pointercancel', endTouchSeek)
  }
  function handleSeekStart(event: PointerEvent): void {
    handleProgressPointerDown(event)
    if (touchUi.value) {
      touch.showControls()
      window.addEventListener('pointerup', endTouchSeek)
      window.addEventListener('pointercancel', endTouchSeek)
    }
  }
  function handleMenuScreen(screen: MenuScreen) {
    currentMenuScreen.value = screen
  }
  /** Скорость выбрана — меню закрывается, как у YouTube. */
  function handleSelectRate(rate: number): void {
    setPlaybackRate(rate, !isPlaying.value)
    closeQualityMenu()
  }

  // Телефон во весь экран — горизонтально, если ролик горизонтальный, как у YouTube.
  watch(isFullscreen, (fullscreen) => {
    if (!touchUi.value) return
    const orientation = window.screen.orientation as typeof window.screen.orientation & {
      lock?: (orientation: string) => Promise<void>
    }
    if (!orientation) return
    if (fullscreen) {
      const video = getVideoElement()
      if (video && video.videoWidth > video.videoHeight) {
        orientation.lock?.('landscape').catch(() => {})
      }
    } else {
      try {
        orientation.unlock?.()
      } catch {
        // Ориентацию не блокировали — снимать нечего.
      }
    }
  })

  // Горячие клавиши: слушает их и выбирает плеер videoPlayerManager, здесь —
  // что они делают с этим плеером.
  const { showHotkeysHelp, toggleHotkeysHelp, handleHotkey } = useVideoHotkeys({
    videoElement,
    isInitialized,
    isLoading,
    isFullscreen,
    isUnavailable: () => !!error.value || torNoticeVisible.value,
    volume,
    togglePlay,
    toggleFullscreen,
    toggleMute,
    setVolume,
    displayVolumeNotification,
    increasePlaybackRate,
    decreasePlaybackRate,
    triggerSeekNotification,
    togglePip: !props.isAudio && isPipSupported ? togglePip : undefined,
    isMenuOpen: () => isQualityMenuOpen.value,
    closeMenu: closeQualityMenu,
  })
  const hotkeysList = HOTKEYS_LIST

  function handleFocusOut(event: FocusEvent): void {
    // Окно ушло в фон — фокус вернётся сюда же.
    if (!document.hasFocus()) return
    const next = event.relatedTarget
    if (next instanceof Node && resolveDomElement(videoContainer)?.contains(next)) return
    pointerMode.value = false
  }

  let unregisterPlayer: (() => void) | null = null

  onMounted(() => {
    // Регистрируем плеер в менеджере (взаимный pause при старте другого плеера).
    unregisterPlayer = videoPlayerManager.register(playerId.value, {
      id: playerId.value,
      pause: () => {
        const video = getVideoElement()
        if (video && !video.paused) video.pause()
      },
      suspendLoad,
      isPlaying: () => isPlaying.value,
      element: () => resolveDomElement(videoContainer),
      isStarted: () => isInitialized.value,
      isHovered: () => isHovering.value,
      isFullscreen: () => isFullscreen.value,
      isPointerMode: () => pointerMode.value,
      handleHotkey,
    })

    loadThumbnail()

    session.startOnOpen()
  })

  onBeforeUnmount(() => {
    cancelClick()
    unbindSeek()
    if (unregisterPlayer) unregisterPlayer()
    // Ролик в окне «картинка в картинке» доигрывает и после ухода со страницы.
    if (!isKeptInPip(getVideoElement())) stopVideo()
  })

  watch(
    () => props.videoUrl,
    () => {
      cancelClick()
      unbindSeek()
      touch.reset()
      resetSession()
      loadThumbnail()
      session.startOnOpen()
    }
  )

  const { isThumbnailLoaded, thumbnailUrl, handleThumbnailLoad, handleThumbnailError } =
    session.poster
  const {
    traffic,
    codecMissing,
    availableQualityLevels,
    currentQualityLevel,
    isAutoQuality,
    setQualityLevel,
    toggleQualityMenu,
    getCurrentQualityLabel,
  } = session.stream
  const { currentTime, duration, progress, bufferedWidth, formatTime } = session.progressState
  const { volumeWidth, handleVolumeMouseDown, handleVolumeClick } = session.volumeState
  const { availablePlaybackRates } = session.rateState
  const { handleMouseEnter, handleMouseLeave, handleMouseMove } = session.controls
  const {
    frameAspect,
    isPortrait,
    domVideoElement,
    containerElement,
    subtitleTracks,
    showThumbnail,
    showSpinner,
    acceptTorBypass,
    copyCodecCommand,
    seekTo,
    onMetadata,
    chapters,
    activeChapter,
    chapterMarkers,
  } = session
  return {
    videoElement,
    videoContainer,
    domVideoElement,
    containerElement,
    frameAspect,
    isPortrait,
    subtitleTracks,
    isThumbnailLoaded,
    thumbnailUrl,
    handleThumbnailLoad,
    handleThumbnailError,

    sleep: session.sleep,
    handleVideoMetadata: onMetadata,
    showThumbnail,
    showSpinner,
    isInitialized,
    isLoading,
    isPlaying,
    isEnded,
    error,
    codecMissing,
    torNoticeVisible,
    acceptTorBypass,
    copyCodecCommand,
    retry: () => initPlayer(true),
    isFullscreen,
    toggleFullscreen,
    isPip: session.pip.isPip,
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
    seekTo,
    handleSeekStart,
    volume,
    volumeWidth,
    isDraggingVolume,
    handleVolumeMouseDown,
    handleVolumeClick,
    toggleMute,
    setVolume,
    touchUi,
    touch,
    touchHolding,
    pinnedControls,
    touchChromeVisible,
    desktopChromeVisible,
    handleTouchPlay,
    handleTouchFullscreen,
    pointerMode,
    shouldHideCursor,
    handleMouseEnter,
    handleMouseMove,
    handleMouseLeave,
    handlePointerDownCapture,
    handleContextMenu,
    handleContainerClick,
    handleFocusOut,
    playTip,
    muteTip,
    fullscreenTip,
    togglePlay,
    bezel: session.notifications.bezel,
    pillText,
    seekIndicator,
    showHotkeysHelp,
    toggleHotkeysHelp,
    hotkeysList,
  }
}

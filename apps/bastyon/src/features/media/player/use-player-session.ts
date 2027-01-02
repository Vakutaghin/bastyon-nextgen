import { onScopeDispose, computed, ref, toRef, watch, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { copyText } from '@/helpers/common/clipboard'
import { LINUX_CODEC_COMMAND } from './services/codec-support'
import { useVideoControls } from './composables/use-video-controls'
import { useVideoProgress } from './composables/use-video-progress'
import { useVideoVolume } from './composables/use-video-volume'
import { useVideoPlaybackRate } from './composables/use-video-playback-rate'
import { useVideoChapters } from './composables/use-video-chapters'
import { useVideoFullscreen } from './composables/use-video-fullscreen'
import { useVideoPip } from './composables/use-video-pip'
import { useVideoHls } from './composables/use-video-hls'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { rememberPosition } from '@/services/media/audio-positions'
import { useSleepTimer } from '../use-sleep-timer'
import { useVideoResume } from './composables/use-video-resume'
import { useVideoViews } from './composables/use-video-views'
import { useBackgroundPlayback } from './composables/use-background-playback'
import { useQueuedVideoStart } from '../use-queued-post'
import { useQueueHandoff } from './composables/use-queue-handoff'
import { useVideoNotifications } from './composables/use-video-notifications'
import { useVideoThumbnail } from './composables/use-video-thumbnail'
import { useVideoSubtitles } from './composables/use-video-subtitles'
import { useVideoElementEvents } from './composables/use-video-element-events'
import { onTorRouteChange } from '@/helpers/tor/route-lifetime'
import { useTorMedia } from '@/composables/use-tor-media'
import { knownLocalCopy } from '@/services/offline-video/offline-lookup'
import { resolveDomElement, resolveVideoElement, type ElementRefValue } from './composables/utils'

import type { VideoPlayerProps } from './player-props'

/** Один экземпляр на элемент видео. Обе оболочки передают только данные и событие конца записи. */
export function usePlayerSession(props: Required<VideoPlayerProps>, onEnded: () => void) {
  const { t } = useI18n()

  const media = useTemplateRef<ElementRefValue>('videoElement')
  const container = useTemplateRef<ElementRefValue>('videoContainer')
  const videoElement = computed(() => resolveVideoElement(media))
  const videoContainer = computed(() => resolveDomElement(container))
  const isPlaying = ref(false)
  const isEnded = ref(false)
  watch(isEnded, (ended) => {
    if (ended && !sleep.ended()) onEnded()
  })
  const playerId = ref(`video-player-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`)

  const auth = useAuthStore()
  const { cancelRestore } = useVideoResume({
    videoElement,
    videoUrl: () => props.videoUrl,
    audioId: () => props.audioId,
    owner: () => auth.getUserAddress || null,
  })
  const notifications = useVideoNotifications()
  const controls = useVideoControls()
  const progressState = useVideoProgress(videoElement, isPlaying)
  const volumeState = useVideoVolume(videoElement)
  const rateState = useVideoPlaybackRate(
    videoElement,
    isPlaying,
    progressState.startProgressAnimation
  )
  const {
    currentTime,
    duration,
    isBuffering,
    updateBuffered,
    updateDuration,
    syncTime,
    stopProgressAnimation,
  } = progressState
  const sleep = useSleepTimer(
    () => currentTime.value,
    () => props.chapters,
    () => videoElement.value?.pause()
  )
  const fullscreen = useVideoFullscreen(videoElement, videoContainer)
  const { isFullscreen, toggleFullscreen } = fullscreen
  const pip = useVideoPip(videoElement)
  const stream = useVideoHls(
    props,
    videoElement,
    volumeState.volume,
    rateState.playbackRate,
    playerId,
    updateBuffered,
    () => videoElementEvents.setupIntersectionObserver(),
    controls.showControlsInitially,
    () => videoElementEvents.setupVideoEventListeners()
  )
  const {
    hls,
    isInitialized,
    isLoading,
    error,
    initPlayer: hlsInitPlayer,
    abortLoading,
    suspendLoad,
  } = stream
  function getVideoElement(): HTMLVideoElement | null {
    return videoElement.value
  }
  const domVideoElement = videoElement
  const containerElement = (): HTMLElement | null => videoContainer.value

  const poster = useVideoThumbnail(videoElement, toRef(props, 'videoUrl'), () =>
    backgroundRefreshMetadata()
  )
  const { thumbnailUrl, aspect, isThumbnailLoaded, handleVideoMetadata } = poster
  /**
   * Рамка по пропорциям ролика: вертикальный не сжимается в узкую полосу внутри
   * 16:9. Шире 16:9 — рамка 16:9 с полосами, как у YouTube; у аудио рамка всегда
   * 16:9 (под визуализацию), сервер отдаёт ему 1.
   */
  const frameAspect = computed<number | null>(() => {
    if (props.isAudio || !aspect.value) return null
    return Math.min(aspect.value, 16 / 9)
  })
  const isPortrait = computed<boolean>(() => (frameAspect.value ?? 16 / 9) < 1)
  // Субтитры (PeerTube captions → blob <track>).
  const { subtitleTracks } = useVideoSubtitles(toRef(props, 'videoUrl'))

  // Фоновое воспроизведение: native media session (Android) + MediaSession API
  // (iOS / web), даунгрейд качества при сворачивании, синхронизация контролов
  // с lock screen. Singleton-контроллер гарантирует, что в каждый момент
  // только один плеер владеет media notification.
  // Ролик из очереди: свёрнутое приложение доигрывает и следующие (ExoPlayer).
  const queueHandoff = useQueueHandoff(() => props.videoUrl)

  const { isInBackground, refreshMetadata: backgroundRefreshMetadata } = useBackgroundPlayback({
    playerId,
    videoElement,
    hls,
    isPlaying,
    isAudio: toRef(props, 'isAudio'),
    sleep,
    getMetadata: () => ({
      title: props.title || t('videoPlayer.defaultTitle'),
      artist: props.artist || '',
      artworkUrl: thumbnailUrl.value || undefined,
    }),
    queueTail: queueHandoff.queueTail,
    sourceUrl: () => props.videoUrl,
    onNativeStart: suspendLoad,
    onNativePosition: (seconds) => {
      if (props.audioId)
        rememberPosition(auth.getUserAddress || null, props.audioId, seconds, duration.value)
    },
    onNativeAdvanced: queueHandoff.onNativeAdvanced,
  })
  const videoElementEvents = useVideoElementEvents({
    videoElement,
    videoContainer,
    playerId,
    isPlaying,
    isEnded,
    isBuffering,
    isInBackground,
    pauseOffscreen: () => props.pauseOffscreen,
    stopProgressAnimation,
    updateDuration,
    updateBuffered,
    handleVideoMetadata: onMetadata,
    syncTime,
    exitFullscreen: () => {
      if (isFullscreen.value) void toggleFullscreen()
    },
  })
  // Видеосервер узнаёт, что ролик смотрят: просмотры и статистика для автора.
  useVideoViews({ videoElement, videoUrl: () => props.videoUrl })

  // === Главы (тайм-коды из описания) — в use-video-chapters. ===
  const { chapterMarkers, activeChapter } = useVideoChapters(
    () => props.chapters,
    duration,
    currentTime
  )
  const chapters = computed(() => props.chapters)

  // Перемотка к моменту (вызывается извне через template ref).
  // Если плеер ещё не инициализирован — запускаем загрузку и применяем seek
  // после готовности.
  let pendingSeek: number | null = null
  const takeVideoStart = useQueuedVideoStart()
  function startOnOpen(): void {
    const start = takeVideoStart(props.videoUrl)
    if (!start) {
      if (props.autoplay) void initPlayer()
      return
    }
    // Свежая позиция ExoPlayer важнее истории, даже для коротких роликов.
    // После паузы загрузку начнет пользователь, в том числе при автовоспроизведении ленты.
    pendingSeek = start.position
    if (start.play) void initPlayer(true)
  }
  function applySeek(seconds: number): void {
    const video = getVideoElement()
    if (!video) return
    const clamped = Math.max(0, seconds)
    const safe =
      video.duration && isFinite(video.duration) && video.duration > 0
        ? Math.min(clamped, video.duration)
        : clamped
    video.currentTime = safe
    currentTime.value = safe
    isEnded.value = false
  }

  function seekTo(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0) return
    cancelRestore()
    const video = getVideoElement()
    if (!video || !isInitialized.value || video.readyState < 1 || isLoading.value) {
      pendingSeek = seconds
      if (!isLoading.value && !isInitialized.value) void initPlayer(true)
      return
    }
    applySeek(seconds)
    if (video.paused) togglePlay()
  }
  /** Перемотка на `delta` секунд от текущего места; `false` — перематывать нечего. */
  function seekBy(delta: number): boolean {
    const video = getVideoElement()
    if (!video || !isFinite(video.duration) || video.duration <= 0) return false
    applySeek(video.currentTime + delta)
    return true
  }

  function onMetadata() {
    handleVideoMetadata()
    if (pendingSeek === null) return
    cancelRestore()
    applySeek(pendingSeek)
    pendingSeek = null
  }
  // Tor: плеер грузит HLS/MP4 напрямую с PeerTube — сервер увидит IP. Первый
  // запуск под Tor показывает предупреждение, initPlayer идёт только после
  // согласия (на этот плеер). Автоплей под Tor тоже упирается в предупреждение.
  const { mediaBlocked, windowBlocked } = useTorMedia()
  const torBypassAccepted = ref(false)
  const torNoticeVisible = ref(false)
  let torPendingForcePlay = false
  let waitingForWindow = false
  onScopeDispose(
    onTorRouteChange(() => {
      torBypassAccepted.value = false
      if (stream.isLocal() || (!isInitialized.value && !isLoading.value)) return
      const video = getVideoElement()
      torPendingForcePlay = isPlaying.value || !!(video && !video.paused)
      if (video && video.currentTime > 0) {
        cancelRestore()
        pendingSeek = video.currentTime
      }
      waitingForWindow = true
      torNoticeVisible.value = false
      isPlaying.value = false
      abortLoading()
    })
  )
  watch(windowBlocked, (blocked) => {
    if (!blocked && waitingForWindow) void initPlayer(torPendingForcePlay)
  })

  function initPlayer(forcePlay = false): ReturnType<typeof hlsInitPlayer> | undefined {
    // Скачанный ролик играет с диска — мимо Tor ничего не уходит.
    const remote =
      mediaBlocked.value && !knownLocalCopy(props.videoUrl) && !/^(blob|data):/.test(props.videoUrl)
    waitingForWindow = remote && windowBlocked.value
    if (waitingForWindow || (remote && !torBypassAccepted.value)) {
      error.value = null
      torPendingForcePlay = forcePlay
      torNoticeVisible.value = !waitingForWindow
      return undefined
    }
    return hlsInitPlayer(forcePlay, mediaBlocked.value && !torBypassAccepted.value)
  }

  function acceptTorBypass(): void {
    if (windowBlocked.value) return
    torBypassAccepted.value = true
    torNoticeVisible.value = false
    void hlsInitPlayer(torPendingForcePlay)
  }

  async function copyCodecCommand(): Promise<void> {
    if (await copyText(LINUX_CODEC_COMMAND)) {
      appToast.success({ message: t('videoMsg.commandCopied') })
    }
  }

  function togglePlay(showNotification = false): void {
    const video = getVideoElement()
    if (!video) return

    if (video.paused) {
      // Сбрасываем флаг завершения, если видео закончилось.
      if (isEnded.value) {
        isEnded.value = false
        video.currentTime = 0
      }

      if (!isInitialized.value) {
        initPlayer(true)
      } else {
        // Иконку — сразу по нажатию: play() ждёт, пока ролик реально тронется.
        if (showNotification) notifications.triggerPlayPauseNotification(true)
        video
          .play()
          .then(() => {
            isPlaying.value = !video.paused
          })
          .catch((err) => {
            // AbortError — паузу нажали раньше, чем ролик успел пойти: это не сбой.
            if (err instanceof DOMException && err.name === 'AbortError') return
            console.error('Error playing video:', err)
          })
      }
    } else {
      video.pause()
      isPlaying.value = false
      if (showNotification) notifications.triggerPlayPauseNotification(false)
    }
  }

  function stopVideo(): void {
    const video = getVideoElement()
    if (video) {
      video.pause()
      video.currentTime = 0
    }
    isPlaying.value = false
    isEnded.value = false
  }

  /**
   * Превью — до запуска ролика (у аудио — всегда). Ролик, запущенный сам (из
   * канала), превью не показывает вовсе: его `load` не наступит, и заглушка,
   * привязанная к нему, мигала бы поверх видео до закрытия.
   */
  const showThumbnail = computed<boolean>(
    () =>
      (props.isAudio || !isInitialized.value) &&
      !!thumbnailUrl.value &&
      (!mediaBlocked.value || torBypassAccepted.value || !!knownLocalCopy(props.videoUrl)) &&
      !isLoading.value &&
      !error.value
  )

  const showSpinner = computed<boolean>(
    () =>
      !error.value &&
      (isLoading.value || (isBuffering.value && isInitialized.value && isPlaying.value))
  )

  function resetSession() {
    sleep.cancel()
    waitingForWindow = false
    pendingSeek = null
    torNoticeVisible.value = false
    torBypassAccepted.value = false
    stopVideo()
    abortLoading()
    error.value = null
    thumbnailUrl.value = null
    isThumbnailLoaded.value = false
    progressState.reset()
  }
  return {
    videoElement,
    videoContainer,
    domVideoElement,
    containerElement,
    getVideoElement,
    playerId,
    isPlaying,
    isEnded,
    stream,
    controls,
    notifications,
    progressState,
    volumeState,
    rateState,
    sleep,
    fullscreen,
    pip,
    poster,
    isPortrait,
    frameAspect,
    subtitleTracks,
    chapters,
    chapterMarkers,
    activeChapter,
    showThumbnail,
    showSpinner,
    torNoticeVisible,
    acceptTorBypass,
    copyCodecCommand,
    seekBy,
    seekTo,
    onMetadata,
    startOnOpen,
    initPlayer,
    togglePlay,
    stopVideo,
    resetSession,
  }
}

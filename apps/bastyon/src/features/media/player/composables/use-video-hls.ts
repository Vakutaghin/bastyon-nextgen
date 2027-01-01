import { createVideoTraffic } from '../services/video-traffic'
import { UserError } from '@/helpers/common/user-error'
import { ref, shallowRef, watch, type Ref, onBeforeUnmount } from 'vue'
import Hls from 'hls.js'
import { t } from '@/i18n'
import { getVideoSourcesFromUrl } from '@/helpers/api/peertube-url'
import { useVideoQuality } from './use-video-quality'
import { VIDEO_LOAD_WATCHDOG_MS } from '@/services/media/video-player-consts'
import { resolveVideoElement, resolvePlayerErrorMessage, type ElementRefValue } from './utils'
import { applyNetworkQualityCap } from '../services/network-quality'
import { keepPlayingInPip, isKeptInPip } from '../pip-keeper'
import { canDecodeH264, isLinuxDesktopApp } from '../services/codec-support'
import {
  initHlsJsVideo,
  initNativeHlsVideo,
  initProgressiveVideo,
  unloadVideo,
  type VideoInitContext,
} from '../services/hls-initializer'

export function useVideoHls(
  p: { videoUrl: string; autoplay: boolean },
  videoElement: Ref<ElementRefValue>,
  volume: Ref<number>,
  playbackRate: Ref<number>,
  playerId: Ref<string>,
  updateBuffered: () => void,
  setupIntersectionObserver: () => void,
  showControlsInitially: Ref<boolean>,
  setupVideoEventListeners: () => void
) {
  const traffic = createVideoTraffic()
  let trackedUrl: string | undefined
  let suspendTransport: ((value: boolean) => void) | undefined
  const hls = shallowRef<Hls | null>(null)
  const isInitialized = ref(false)
  const isLoading = ref(false)
  const error = ref<string | null>(null)
  /** Окно не декодирует H.264: вместо «Повторить» — что поставить (Linux). */
  const codecMissing = ref<'linux' | 'other' | null>(null)

  // Номер текущей инициализации: всё, что стартовало раньше, после await
  // молча выходит (S26 — повторный клик по спиннеру плодил вторые Hls).
  let initGeneration = 0
  let localSource = false

  let stopNativeHls: (() => void) | null = null
  let cancelResume: (() => void) | undefined
  let source: AbortController | undefined
  const { resetQuality, onManifest, ...quality } = useVideoQuality(hls)

  function releaseSource() {
    source?.abort()
    source = undefined
    cancelResume?.()
    suspendTransport = undefined
    const instance = hls.value
    hls.value = null
    instance?.destroy()
    stopNativeHls?.()
    stopNativeHls = null
    resetQuality()
  }

  // Watchdog начальной загрузки: гасит вечный спиннер, если плеер так и не
  // инициализировался (зависший манифест/сегмент, не отдающий даже ошибку).
  let watchdogTimer: ReturnType<typeof setTimeout> | null = null
  const clearWatchdog = (): void => {
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer)
      watchdogTimer = null
    }
  }
  watch(
    isLoading,
    (loading) => {
      if (!loading) clearWatchdog()
    },
    { flush: 'sync' }
  )

  /**
   * Запустили другой ролик: этот на паузе и дальше не качает, пока его снова
   * не запустят или не перемотают. Иначе на медленной сети недосмотренный
   * ролик набирал свой буфер наперегонки с тем, который смотрят.
   */
  const suspendLoad = (): void => {
    // Приостановить еще нечего. Отменяем и поздний автозапуск, включая MP4.
    if (isLoading.value) {
      abortLoading()
      return
    }
    const video = resolveVideoElement(videoElement)
    if (video && hls.value) suspendInstance(video, hls.value)
  }

  function suspendInstance(video: HTMLVideoElement, instance: Hls) {
    if (cancelResume) return
    suspendTransport?.(true)
    instance.stopLoad()
    cancelResume = () => {
      cancelResume = undefined
      video.removeEventListener('play', resume)
      video.removeEventListener('seeking', resume)
    }
    const resume = () => {
      cancelResume?.()
      if (hls.value === instance || isKeptInPip(video)) {
        suspendTransport?.(false)
        instance.startLoad(-1)
      }
    }
    video.addEventListener('play', resume)
    video.addEventListener('seeking', resume)
  }

  /**
   * Инициализация проигрывателя
   */
  const initPlayer = async (forcePlay = false, localOnly = false) => {
    if (!p.videoUrl) {
      error.value = t('videoMsg.videoUrlMissing')
      isLoading.value = false
      return
    }

    // Каждая (пере)инициализация — чистый старт: снимаем прошлый watchdog и
    // разрешаем ровно один mp4-fallback в этой сессии воспроизведения.
    clearWatchdog()
    let hasFallenBack = false
    // Переход на прямой mp4 — появляется, когда источники ролика известны.
    // `false` — переходить не на что: mp4 нет или он уже был.
    let fallbackToProgressive: (() => boolean) | null = null

    // S26: инициализация асинхронная (getVideoSourcesFromUrl), и второй клик
    // по спиннеру запускал её повторно — появлялся второй `new Hls()`, а
    // первый оставался сиротой и продолжал качать сегменты. Поколение
    // отсекает обогнанную попытку, а прошлый инстанс сносим сразу.
    localSource = false
    const generation = ++initGeneration
    releaseSource()
    isInitialized.value = false
    source = new AbortController()
    const signal = source.signal
    if (trackedUrl !== p.videoUrl) Object.assign(traffic, createVideoTraffic())
    trackedUrl = p.videoUrl
    traffic.mode = 'idle'

    try {
      isLoading.value = true
      error.value = null
      codecMissing.value = null

      const video = resolveVideoElement(videoElement)
      if (!video) {
        throw new Error('Video element not found or not an HTMLVideoElement')
      }

      const ctx: VideoInitContext = {
        volume,
        playbackRate,
        showControlsInitially,
        isLoading,
        isInitialized,
        error,
        playerId,
        autoplay: p.autoplay,
        forcePlay,
        signal,
        isCurrent: () => !signal.aborted,
        setupVideoEventListeners,
        updateBuffered,
        setupIntersectionObserver,
      }

      // Watchdog: если за VIDEO_LOAD_WATCHDOG_MS плеер не инициализировался (зависшая
      // загрузка, не отдающая даже ошибку) — пробуем прямой mp4, а если и он уже был
      // или его нет — показываем ошибку + кнопку «Повторить».
      const armWatchdog = (): void => {
        clearWatchdog()
        watchdogTimer = setTimeout(() => {
          watchdogTimer = null
          if (!isLoading.value || generation !== initGeneration) return
          if (fallbackToProgressive?.()) return
          abortLoading()
          error.value = t('videoMsg.loadTimeout')
        }, VIDEO_LOAD_WATCHDOG_MS)
      }
      armWatchdog()

      // Проверяем, является ли URL blob URL или обычным URL для локального видео
      const isBlobUrl = p.videoUrl.startsWith('blob:') || p.videoUrl.startsWith('data:')

      if (isBlobUrl) {
        localSource = true
        traffic.mode = 'local'
        initProgressiveVideo(video, p.videoUrl, ctx, 0, 'videoMsg.loadError')
        return
      }

      // Ролики PeerTube — H.264. Окно его не декодирует — не пробуем, а
      // говорим, чего не хватает (см. codec-support).
      if (!canDecodeH264()) {
        clearWatchdog()
        codecMissing.value = isLinuxDesktopApp() ? 'linux' : 'other'
        error.value = t(
          codecMissing.value === 'linux' ? 'videoMsg.codecMissingLinux' : 'videoMsg.codecMissing'
        )
        isLoading.value = false
        return
      }

      // Для PeerTube URL берём оба источника одним запросом: HLS и прямой mp4 (fallback).
      const sources = await getVideoSourcesFromUrl(p.videoUrl)
      const { hlsPlaylistUrl, peers, local } = sources

      // Пока ходили за источниками, плеер мог переинициализироваться — тогда
      // этот проход больше никому не нужен (S26).
      if (generation !== initGeneration) return

      if (localOnly && !local) {
        abortLoading()
        return
      }
      localSource = !!local

      // Деградация на прямой mp4 на той же ноде, когда HLS фатально не воспроизводится.
      // Срабатывает максимум один раз.
      fallbackToProgressive = (): boolean => {
        const { progressiveUrl } = sources
        const v = resolveVideoElement(videoElement)
        if (hasFallenBack || !progressiveUrl || !v) return false
        hasFallenBack = true
        // HLS мог оборваться посреди ролика: продолжаем с того же места и
        // играем, только если ролик играл. Снять до destroy() — тот обнуляет <video>.
        const resumeAt = v.currentTime
        const wasPlaying = !v.paused
        const started = isInitialized.value
        releaseSource()
        source = new AbortController()
        const directSignal = source.signal
        isLoading.value = true
        error.value = null
        const resumeCtx = {
          ...ctx,
          signal: directSignal,
          isCurrent: () => !directSignal.aborted,
          ...(started ? { autoplay: false, forcePlay: wasPlaying } : {}),
        }
        traffic.mode = 'server'
        armWatchdog()
        initProgressiveVideo(v, progressiveUrl, resumeCtx, resumeAt)
        return true
      }
      const onHlsFailure = (): void => {
        if (signal.aborted || fallbackToProgressive?.()) return
        releaseSource()
        error.value = t('videoMsg.playbackError')
        isLoading.value = false
      }

      const { progressiveUrl } = sources
      // Нет HLS, но есть прямой файл — играем его сразу (старые web-видео / нода без HLS).
      if (!hlsPlaylistUrl) {
        if (progressiveUrl) {
          fallbackToProgressive = null
          traffic.mode = local ? 'local' : 'server'
          initProgressiveVideo(video, progressiveUrl, ctx)
          return
        }
        throw new UserError(t('videoMsg.hlsPlaylistNotFound'))
      }

      if (Hls.isSupported()) {
        // Используем HLS.js для браузеров без нативной поддержки HLS
        traffic.mode = 'hls'
        hls.value = initHlsJsVideo(
          video,
          hlsPlaylistUrl,
          ctx,
          (instance) => {
            // MANIFEST_PARSED — обновляем список качества для UI
            if (signal.aborted) return
            // На медленной сети ограничиваем ABR сверху (быстрее первый кадр).
            applyNetworkQualityCap(instance)
            onManifest(instance)
            // Отслеживаем изменения уровня качества из HLS auto-switch
            instance.on(Hls.Events.LEVEL_SWITCHED, () => {
              if (!signal.aborted) quality.currentQualityLevel.value = instance.currentLevel
            })
          },
          onHlsFailure,
          {
            source: peers,
            traffic,
            setSuspend: (fn) => {
              suspendTransport = fn
            },
          }
        )
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        // Нативная поддержка HLS (Safari) — при ошибке тоже деградируем на mp4.
        traffic.mode = 'server'
        stopNativeHls = initNativeHlsVideo(video, hlsPlaylistUrl, ctx, onHlsFailure)
      } else if (progressiveUrl) {
        traffic.mode = 'server'
        fallbackToProgressive = null
        // Ни hls.js, ни нативного HLS — но есть прямой mp4.
        initProgressiveVideo(video, progressiveUrl, ctx)
      } else {
        throw new UserError(t('videoMsg.hlsNotSupported'))
      }
    } catch (err) {
      if (generation !== initGeneration) return
      releaseSource()
      error.value = resolvePlayerErrorMessage(err)
      isLoading.value = false
      console.error('Video player initialization error:', err)
    }
  }

  /**
   * Оборвать загрузку и снять ролик: начатая инициализация, вернувшись из
   * сети, молча выходит, поток закрыт, у `<video>` нет источника. Без этого
   * ролик, который ещё грузился, когда плеер закрыли, догружался и играл
   * вне страницы: остановить его было нечем, кроме выхода из приложения.
   */
  const abortLoading = (): void => {
    initGeneration++
    // Оборванная загрузка спиннер уже не снимет — снимаем сами.
    isLoading.value = false
    clearWatchdog()
    releaseSource()
    isInitialized.value = false
    const video = resolveVideoElement(videoElement)
    if (video) unloadVideo(video)
  }

  onBeforeUnmount(() => {
    clearWatchdog()
    // Ролик в «картинке в картинке» доигрывает в окне (pip-keeper): поток
    // закроется, когда закроют окно.
    const video = resolveVideoElement(videoElement)
    const instance = hls.value
    const stopNative = stopNativeHls
    const kept =
      !!video &&
      keepPlayingInPip(
        video,
        () => {
          source?.abort()
          cancelResume?.()
          instance?.destroy()
          stopNative?.()
        },
        localSource,
        instance ? () => suspendInstance(video, instance) : undefined
      )
    if (kept) {
      hls.value = null
      stopNativeHls = null
      return
    }
    abortLoading()
  })

  return {
    hls,
    traffic,
    isLocal: () => localSource,
    isInitialized,
    isLoading,
    error,
    codecMissing,
    ...quality,
    initPlayer,
    abortLoading,
    suspendLoad,
  }
}

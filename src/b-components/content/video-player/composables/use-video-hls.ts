import { createVideoTraffic } from '../services/video-traffic'
import { UserError } from '@/helpers/common/user-error'
import { ref, shallowRef, computed, watch, type Ref, onBeforeUnmount } from 'vue'
import Hls from 'hls.js'
import { t } from '@/i18n'
import { getVideoSourcesFromUrl } from '@/helpers/api/peertube-url'
import {
  levelForQuality,
  levelQuality,
  preferredQuality,
  qualityLabel,
  setPreferredQuality,
} from '@/services/media/video-quality'
import { VIDEO_LOAD_WATCHDOG_MS } from '../consts'
import { resolveVideoElement, resolvePlayerErrorMessage, type ElementRefValue } from './utils'
import { applyNetworkQualityCap } from '../services/network-quality'
import { keepPlayingInPip } from '../pip-keeper'
import { canDecodeH264, isLinuxDesktopApp } from '../services/codec-support'
import {
  initBlobVideo,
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
  let suspendPeers: ((value: boolean) => void) | undefined
  const hls = shallowRef<Hls | null>(null)
  const isInitialized = ref(false)
  const isLoading = ref(false)
  const error = ref<string | null>(null)
  /** Окно не декодирует H.264: вместо «Повторить» — что поставить (Linux). */
  const codecMissing = ref<'linux' | 'other' | null>(null)

  // Номер текущей инициализации: всё, что стартовало раньше, после await
  // молча выходит (S26 — повторный клик по спиннеру плодил вторые Hls).
  let initGeneration = 0

  // Слежка за плейлистом, который играет сам <video> (Safari без MediaSource).
  let stopNativeHls: (() => void) | null = null
  const releaseNativeHls = (): void => {
    stopNativeHls?.()
    stopNativeHls = null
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
  // Успешная инициализация (в т.ч. после mp4-fallback) — снимаем watchdog.
  watch(isInitialized, (initialized) => {
    if (initialized) clearWatchdog()
  })

  // Состояние для управления качеством видео
  const isQualityMenuOpen = ref(false)
  const availableQualityLevels = ref<Array<{ index: number; height: number; label: string }>>([])
  const currentQualityLevel = ref<number | null>(null)
  /**
   * Качество подбирает сам плеер — пункт «Авто», как у YouTube. Раньше в меню
   * были только конкретные качества: выбрав одно, вернуть автоподбор было нельзя.
   */
  const isAutoQuality = ref(preferredQuality.value === null)

  // Состояние для текущего экрана меню (main, quality, speed)
  type MenuScreen = 'main' | 'quality' | 'speed' | 'stats'
  const currentMenuScreen = ref<MenuScreen>('main')

  /**
   * Обновляет список доступных уровней качества
   */
  const updateQualityLevels = () => {
    if (!hls.value || !hls.value.levels || hls.value.levels.length === 0) {
      availableQualityLevels.value = []
      return
    }

    const levels = hls.value.levels.map((level, index) => ({
      index,
      height: levelQuality(level),
      label: qualityLabel(level),
    }))

    // Сортируем по высоте (от большего к меньшему)
    levels.sort((a, b) => b.height - a.height)

    availableQualityLevels.value = levels

    // Устанавливаем текущий уровень качества
    if (hls.value.currentLevel !== null && hls.value.currentLevel !== undefined) {
      currentQualityLevel.value = hls.value.currentLevel
    } else {
      currentQualityLevel.value = hls.value.firstLevel
    }
  }

  /**
   * Качество, выбранное в этом или другом плеере. До первого куска (`start`) —
   * ещё и стартовым: иначе плеер сперва качал бы плейлист и кусок того уровня,
   * который выбрал сам, а у многочасового ролика один плейлист — полмегабайта.
   */
  const applyPreferredQuality = (instance: Hls, start = false): void => {
    const quality = preferredQuality.value
    isAutoQuality.value = quality === null
    if (quality === null) {
      if (instance.manualLevel !== -1) instance.loadLevel = -1
      return
    }
    const index = levelForQuality(instance.levels ?? [], quality)
    if (index === -1) return
    currentQualityLevel.value = index
    if (instance.manualLevel === index) return
    if (start) instance.startLevel = index
    instance.loadLevel = index
  }

  /** Переключает качество видео; `-1` — «Авто». Помнится и для других роликов. */
  const setQualityLevel = (levelIndex: number) => {
    if (!hls.value) return

    hls.value.currentLevel = levelIndex
    isAutoQuality.value = levelIndex === -1
    if (levelIndex !== -1) currentQualityLevel.value = levelIndex
    const level = hls.value.levels?.[levelIndex]
    setPreferredQuality(level ? levelQuality(level) : null)
    currentMenuScreen.value = 'main'
    isQualityMenuOpen.value = false
  }

  // Качество сменили в другом плеере — следующие куски этого будут такими же.
  watch(preferredQuality, () => {
    if (hls.value) applyPreferredQuality(hls.value as Hls)
  })

  /**
   * Запустили другой ролик: этот на паузе и дальше не качает, пока его снова
   * не запустят или не перемотают. Иначе на медленной сети недосмотренный
   * ролик набирал свой буфер наперегонки с тем, который смотрят.
   */
  const suspendLoad = (): void => {
    const instance = hls.value
    const video = resolveVideoElement(videoElement)
    if (!instance || !video) return
    suspendPeers?.(true)
    instance.stopLoad()
    const resume = (): void => {
      video.removeEventListener('play', resume)
      video.removeEventListener('seeking', resume)
      if (hls.value === instance) {
        suspendPeers?.(false)
        instance.startLoad(-1)
      }
    }
    video.addEventListener('play', resume)
    video.addEventListener('seeking', resume)
  }

  /**
   * Открывает меню качества
   */
  const openQualityMenu = () => {
    currentMenuScreen.value = 'quality'
  }

  /**
   * Открывает меню скорости
   */
  const openSpeedMenu = () => {
    currentMenuScreen.value = 'speed'
  }

  /**
   * Возвращается в главное меню
   */
  const goBackToMainMenu = () => {
    currentMenuScreen.value = 'main'
  }

  /**
   * Открывает и закрывает меню настроек. Клик мимо меню и Esc закрывают его
   * сами (player-settings, горячие клавиши).
   */
  const toggleQualityMenu = () => {
    isQualityMenuOpen.value = !isQualityMenuOpen.value
    currentMenuScreen.value = 'main'
  }

  const closeQualityMenu = () => {
    isQualityMenuOpen.value = false
    currentMenuScreen.value = 'main'
  }

  /**
   * Получает текущую метку качества
   */
  const getCurrentQualityLabel = computed(() => {
    const auto = t('videoMsg.qualityAuto')
    const level =
      currentQualityLevel.value !== null && hls.value?.levels
        ? hls.value.levels[currentQualityLevel.value]
        : undefined
    const label = level ? qualityLabel(level) : null
    // «Авто (720p)» — что плеер выбрал сам, как у YouTube.
    if (isAutoQuality.value) return label ? `${auto} (${label})` : auto
    return label ?? auto
  })

  /**
   * Инициализация проигрывателя
   */
  const initPlayer = async (forcePlay = false) => {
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
    const generation = ++initGeneration
    if (hls.value) {
      hls.value.destroy()
      hls.value = null
    }
    releaseNativeHls()
    suspendPeers = undefined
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
        isCurrent: () => generation === initGeneration,
        setupVideoEventListeners,
        updateBuffered,
        setupIntersectionObserver,
      }

      // Watchdog: если за VIDEO_LOAD_WATCHDOG_MS плеер не инициализировался (зависшая
      // загрузка, не отдающая даже ошибку) — пробуем прямой mp4, а если и он уже был
      // или его нет — показываем ошибку + кнопку «Повторить».
      const armWatchdog = (): void => {
        watchdogTimer = setTimeout(() => {
          watchdogTimer = null
          if (isInitialized.value || generation !== initGeneration) return
          if (fallbackToProgressive?.()) {
            armWatchdog()
            return
          }
          if (hls.value) {
            hls.value.destroy()
            hls.value = null
          }
          error.value = t('videoMsg.loadTimeout')
          isLoading.value = false
        }, VIDEO_LOAD_WATCHDOG_MS)
      }
      armWatchdog()

      // Проверяем, является ли URL blob URL или обычным URL для локального видео
      const isBlobUrl = p.videoUrl.startsWith('blob:') || p.videoUrl.startsWith('data:')

      if (isBlobUrl) {
        traffic.mode = 'local'
        initBlobVideo(video, p.videoUrl, ctx)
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
      const { hlsPlaylistUrl, progressiveUrl, peers, local } = await getVideoSourcesFromUrl(
        p.videoUrl
      )

      // Пока ходили за источниками, плеер мог переинициализироваться — тогда
      // этот проход больше никому не нужен (S26).
      if (generation !== initGeneration) return

      // Деградация на прямой mp4 на той же ноде, когда HLS фатально не воспроизводится.
      // Срабатывает максимум один раз.
      fallbackToProgressive = (): boolean => {
        const v = resolveVideoElement(videoElement)
        if (hasFallenBack || !progressiveUrl || !v) return false
        hasFallenBack = true
        // HLS мог оборваться посреди ролика: продолжаем с того же места и
        // играем, только если ролик играл. Снять до destroy() — тот обнуляет <video>.
        const resumeAt = v.currentTime
        const wasPlaying = !v.paused
        if (hls.value) {
          hls.value.destroy()
          hls.value = null
        }
        releaseNativeHls()
        console.warn('HLS unrecoverable — falling back to progressive mp4')
        isLoading.value = true
        error.value = null
        const resumeCtx = isInitialized.value
          ? { ...ctx, autoplay: false, forcePlay: wasPlaying }
          : ctx
        traffic.mode = 'server'
        initProgressiveVideo(v, progressiveUrl, resumeCtx, resumeAt)
        return true
      }
      // HLS не воспроизводится: на mp4, а если его нет — ошибка.
      const onHlsFailure = (): void => {
        if (fallbackToProgressive?.()) return
        clearWatchdog()
        if (hls.value) {
          hls.value.destroy()
          hls.value = null
        }
        releaseNativeHls()
        error.value = t('videoMsg.playbackError')
        isLoading.value = false
      }

      // Нет HLS, но есть прямой файл — играем его сразу (старые web-видео / нода без HLS).
      if (!hlsPlaylistUrl) {
        if (progressiveUrl) {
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
            updateQualityLevels()
            // На медленной сети ограничиваем ABR сверху (быстрее первый кадр).
            applyNetworkQualityCap(instance)
            applyPreferredQuality(instance, true)
            // Отслеживаем изменения уровня качества из HLS auto-switch
            instance.on(Hls.Events.LEVEL_SWITCHED, () => {
              currentQualityLevel.value = instance.currentLevel
            })
          },
          onHlsFailure,
          {
            source: peers,
            traffic,
            setSuspend: (fn) => {
              suspendPeers = fn
            },
          }
        )
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        // Нативная поддержка HLS (Safari) — при ошибке тоже деградируем на mp4.
        traffic.mode = 'server'
        stopNativeHls = initNativeHlsVideo(video, hlsPlaylistUrl, ctx, onHlsFailure)
      } else if (progressiveUrl) {
        traffic.mode = 'server'
        // Ни hls.js, ни нативного HLS — но есть прямой mp4.
        initProgressiveVideo(video, progressiveUrl, ctx)
      } else {
        throw new UserError(t('videoMsg.hlsNotSupported'))
      }
    } catch (err) {
      if (generation !== initGeneration) return
      clearWatchdog()
      error.value = resolvePlayerErrorMessage(err)
      isLoading.value = false
      console.error('Video player initialization error:', err)
    }
  }

  /** Повторная попытка после ошибки: чистим инстанс/watchdog и инициализируем заново. */
  const retry = (): void => {
    clearWatchdog()
    if (hls.value) {
      hls.value.destroy()
      hls.value = null
    }
    releaseNativeHls()
    isInitialized.value = false
    error.value = null
    initPlayer(true)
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
    if (hls.value) {
      hls.value.destroy()
      hls.value = null
    }
    releaseNativeHls()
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
      keepPlayingInPip(video, () => {
        instance?.destroy()
        stopNative?.()
      })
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
    isInitialized,
    isLoading,
    error,
    codecMissing,
    isQualityMenuOpen,
    availableQualityLevels,
    currentQualityLevel,
    isAutoQuality,
    currentMenuScreen,
    initPlayer,
    retry,
    abortLoading,
    suspendLoad,
    updateQualityLevels,
    setQualityLevel,
    openQualityMenu,
    openSpeedMenu,
    goBackToMainMenu,
    toggleQualityMenu,
    closeQualityMenu,
    getCurrentQualityLabel,
  }
}

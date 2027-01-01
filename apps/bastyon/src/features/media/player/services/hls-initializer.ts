/**
 * Ветки инициализации видео в зависимости от source/окружения:
 * - {@link initHlsJsVideo} — HLS.js (для большинства браузеров)
 * - {@link initNativeHlsVideo} — нативный HLS (Safari)
 * - {@link initProgressiveVideo} — прямой mp4 (fallback, когда HLS не воспроизводится)
 *
 * Каждая ветка делает одинаковый «финализ»: проставляет volume/playbackRate,
 * включает контролы на 3с, ставит IntersectionObserver, и опционально
 * автоплеит. Чтобы не дублировать — {@link finalizeVideoInit}.
 */

import { nextTick, type Ref } from 'vue'
import Hls from 'hls.js'
import { VIDEO_LOAD_WATCHDOG_MS } from '@/services/media/video-player-consts'
import { t } from '@/i18n'
import { videoPlayerManager } from '@/services/media/video-player-manager'
import { tryAutoplay } from '../composables/utils'
import { attachHlsErrorRecovery, HLS_LOAD_POLICY } from '@/services/media/hls-error-recovery'
import { knownBandwidth, rememberBandwidth } from './network-quality'

import { attachPeerTransport } from './hls-peer-transport'
import type { VideoTraffic } from './video-traffic'
import type { PeerVideoSource } from '@/helpers/api/peertube-url'

export interface VideoInitContext {
  signal: AbortSignal
  volume: Ref<number>
  playbackRate: Ref<number>
  showControlsInitially: Ref<boolean>
  isLoading: Ref<boolean>
  isInitialized: Ref<boolean>
  error: Ref<string | null>
  playerId: Ref<string>
  autoplay: boolean
  forcePlay: boolean
  /**
   * Эта загрузка ещё нужна: плеер не закрыт и не начал загрузку заново.
   * Иначе ролик, догрузившийся после закрытия, заиграл бы вне страницы —
   * без кнопок, мимо правила «играет один».
   */
  isCurrent: () => boolean
  setupVideoEventListeners: () => void
  updateBuffered: () => void
  setupIntersectionObserver: () => void
}

/**
 * Снять с `<video>` источник: загрузка обрывается, а `loadedmetadata`
 * прошлого источника уже не наступит и ролик не запустит.
 */
export function unloadVideo(video: HTMLVideoElement): void {
  video.pause()
  if (!video.hasAttribute('src') && !video.currentSrc) return
  video.removeAttribute('src')
  video.load()
}

/** Общий «после-инициализационный» хвост: setup events, volume, autoplay, observer. */
function finalizeVideoInit(video: HTMLVideoElement, ctx: VideoInitContext): void {
  if (!ctx.isCurrent()) return
  ctx.isLoading.value = false
  ctx.isInitialized.value = true
  ctx.showControlsInitially.value = true
  setTimeout(() => {
    if (ctx.isCurrent()) ctx.showControlsInitially.value = false
  }, 3000)

  ctx.setupVideoEventListeners()

  video.volume = ctx.volume.value
  video.playbackRate = ctx.playbackRate.value

  setTimeout(() => {
    if (ctx.isCurrent()) ctx.updateBuffered()
  }, 300)

  nextTick(() => {
    if (ctx.isCurrent()) ctx.setupIntersectionObserver()
  })

  if (ctx.autoplay || ctx.forcePlay) {
    // Останавливаем все другие видеоплееры перед автозапуском
    videoPlayerManager.pauseAllExcept(ctx.playerId.value)
    tryAutoplay(video)
  }
}

// Метаданные не гарантируют первый кадр. Учитываем и остановку после исчерпания буфера.
function watchProgressivePlayback(
  video: HTMLVideoElement,
  ctx: VideoInitContext,
  errorKey: string
) {
  let last = video.currentTime
  let timer: ReturnType<typeof setTimeout> | undefined
  function clear() {
    clearTimeout(timer)
    timer = undefined
  }
  function arm() {
    clear()
    if (
      !ctx.isCurrent() ||
      video.paused ||
      video.ended ||
      (document.hidden && document.pictureInPictureElement !== video)
    )
      return
    last = video.currentTime
    timer = setTimeout(() => {
      if (!ctx.isCurrent()) return
      if (
        video.paused ||
        video.ended ||
        video.currentTime !== last ||
        (document.hidden && document.pictureInPictureElement !== video)
      )
        return arm()
      video.pause()
      ctx.error.value = t(errorKey)
      ctx.isLoading.value = false
    }, VIDEO_LOAD_WATCHDOG_MS)
  }
  const options = { signal: ctx.signal }
  for (const event of ['play', 'seeking', 'seeked', 'playing'])
    video.addEventListener(event, arm, options)
  video.addEventListener(
    'waiting',
    () => {
      if (timer === undefined) arm()
    },
    options
  )
  for (const event of ['pause', 'ended', 'error']) video.addEventListener(event, clear, options)
  document.addEventListener('visibilitychange', arm, options)
  ctx.signal.addEventListener('abort', clear, { once: true })
  arm()
}

/**
 * Прямой mp4 на том же `<video>` — деградация, когда HLS фатально не воспроизвёлся.
 * Источник (`videoUrl`) — прогрессивный файл с той же ноды; см. getProgressiveVideoUrl.
 *
 * `resumeAt` — с какой секунды продолжить: HLS мог оборваться посреди ролика,
 * и начинать заново с нуля нельзя.
 */
export function initProgressiveVideo(
  video: HTMLVideoElement,
  videoUrl: string,
  ctx: VideoInitContext,
  resumeAt = 0,
  errorKey = 'videoMsg.playbackError'
): void {
  video.src = videoUrl
  video.load()

  video.addEventListener(
    'loadedmetadata',
    () => {
      if (!ctx.isCurrent()) return
      watchProgressivePlayback(video, ctx, errorKey)
      if (resumeAt > 0 && resumeAt < video.duration) video.currentTime = resumeAt
      finalizeVideoInit(video, ctx)
    },
    { once: true, signal: ctx.signal }
  )

  video.addEventListener(
    'error',
    () => {
      if (!ctx.isCurrent()) return
      ctx.isLoading.value = false
      ctx.error.value = t(errorKey)
    },
    { once: true, signal: ctx.signal }
  )
}

/**
 * HLS.js — для браузеров без нативной поддержки HLS.
 *
 * Возвращает инстанс Hls — caller должен сохранить ссылку и destroy() в onBeforeUnmount.
 * `onLevelsLoaded` вызывается после MANIFEST_PARSED, чтобы caller мог обновить
 * UI списка качества (composable держит реактивный список).
 */
export function initHlsJsVideo(
  video: HTMLVideoElement,
  playlistUrl: string,
  ctx: VideoInitContext,
  onLevelsLoaded: (hls: Hls) => void,
  onExhausted?: () => void,
  transport?: {
    source?: PeerVideoSource
    traffic: VideoTraffic
    setSuspend: (fn?: (value: boolean) => void) => void
  }
): Hls {
  const bandwidth = knownBandwidth()
  const hls = new Hls({
    enableWorker: true,
    lowLatencyMode: false,
    ...(bandwidth ? { abrEwmaDefaultEstimate: bandwidth } : {}),
    maxBufferLength: 60,
    maxMaxBufferLength: 300,
    // Жёсткий потолок в байтах: на 4K стриме без него буфер съедает >1GB RAM и убивает мобильный браузер
    maxBufferSize: 60 * 1000 * 1000,
    // Слабый процессор не успевает декодировать (теряется больше 20% кадров) —
    // качество на ступень ниже. Без этого ABR смотрел только на сеть и на
    // Celeron держал 1080p, загружая оба ядра. capLevelToPlayerSize не берём:
    // он раз в секунду переписывает autoLevelCapping и снял бы потолок сети.
    capLevelOnFPSDrop: true,
    ...HLS_LOAD_POLICY,
  })

  const suspendPeers =
    transport && attachPeerTransport(hls, transport.source, transport.traffic, video)
  hls.loadSource(playlistUrl)
  hls.attachMedia(video)

  hls.on(Hls.Events.MANIFEST_PARSED, () => {
    if (!ctx.isCurrent()) return
    onLevelsLoaded(hls)
    finalizeVideoInit(video, ctx)
  })

  hls.on(Hls.Events.FRAG_BUFFERED, () => rememberBandwidth(hls.bandwidthEstimate))

  const suspendRecovery = attachHlsErrorRecovery(hls, ctx.error, ctx.isLoading, onExhausted)
  transport?.setSuspend((paused) => {
    suspendRecovery(paused)
    suspendPeers?.(paused)
  })

  return hls
}

/** Столько плейлист, который играет сам `<video>`, может стоять на месте, пока должен играть. */
export const NATIVE_HLS_STALL_MS = 15_000

/**
 * Нативный HLS (Safari без MediaSource — старые iPhone) — назначаем playlistUrl
 * как src. `onError` (если передан) вызывается при ошибке загрузки — caller может
 * деградировать на прямой mp4.
 *
 * Safari на битых кусках не шлёт `error`: плейлист разобран, а ролик молча стоит
 * (`stalled`). Поэтому сдаёмся и тогда, когда ролик должен играть, а время не
 * двигается {@link NATIVE_HLS_STALL_MS}.
 *
 * Возвращает функцию, которая снимает слежку: её зовут при переходе на mp4,
 * повторной инициализации и размонтировании.
 */
export function initNativeHlsVideo(
  video: HTMLVideoElement,
  playlistUrl: string,
  ctx: VideoInitContext,
  onError?: () => void
): () => void {
  const session = new AbortController()
  video.src = playlistUrl

  if (onError) {
    let lastTime = -1
    let stuckSince = Date.now()
    const fail = (): void => {
      if (session.signal.aborted) return
      session.abort()
      onError()
    }
    const poll = setInterval(() => {
      if (video.paused || video.ended || video.currentTime !== lastTime) {
        lastTime = video.currentTime
        stuckSince = Date.now()
        return
      }
      if (Date.now() - stuckSince >= NATIVE_HLS_STALL_MS) fail()
    }, 1000)
    session.signal.addEventListener('abort', () => clearInterval(poll))
    video.addEventListener('error', fail, { signal: session.signal })
  }

  finalizeVideoInit(video, ctx)
  return () => session.abort()
}

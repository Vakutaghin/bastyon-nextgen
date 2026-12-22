// Звук мини-плеера: один `<audio>` на приложение, HLS через hls.js (или сам
// элемент там, где HLS понимает браузер), прямой файл — если HLS не пошёл.
//
// Живёт вне дерева Vue: переходы по страницам его не прерывают. С плеерами в
// ленте договаривается через videoPlayerManager — играет кто-то один; в
// системный плеер (экран блокировки, наушники, уведомление Android) выходит
// через backgroundMediaController, с кнопками «следующий» и «предыдущий».

import { reactive, watch } from 'vue'
import { getActivePinia } from 'pinia'
import Hls from 'hls.js'

import { getVideoSourcesFromUrl } from '@/helpers/api/peertube-url'
import { knownLocalCopy } from '@/services/offline-video/offline-lookup'
import { HLS_LOAD_POLICY } from './hls-error-recovery'
import { videoPlayerManager } from './video-player-manager'
import { backgroundMediaController, type MediaSessionPayload } from './background-media-controller'
import { logger } from '@/services/logger'
import { playbackRate } from '@/services/media/playback-rate'
import { t } from '@/i18n'
import type { QueueItem } from '@/stores/playback-queue-store'
import { onTorRouteChange } from '@/helpers/tor/route-lifetime'
import { useTorStore } from '@/stores/tor-store'
import { routeUnknownWithoutStore } from '@/helpers/tor/tor-gate'

const log = logger.scope('[audio-engine]')

const PLAYER_ID = 'mini-player'

export interface AudioEngineState {
  /** Что загружено (txid). */
  itemId: string | null
  playing: boolean
  loading: boolean
  position: number
  duration: number
  /** Текст ошибки для человека. */
  error: string | null
  /** Tor включён: звук грузится напрямую с сервера PeerTube — ждём согласия. */
  torBlocked: boolean
}

export interface AudioEngineHooks {
  onStop?: () => void
  onEnded: () => void
  onNext: () => void
  onPrevious: () => void
  /** Позиция раз в секунду — для «где остановились». */
  onProgress?: (itemId: string, position: number, duration: number) => void
  /** Есть ли соседние треки — кнопки очереди в уведомлении Android. */
  hasQueue?: () => boolean
}

export const audioState: AudioEngineState = reactive({
  itemId: null,
  playing: false,
  loading: false,
  position: 0,
  duration: 0,
  error: null,
  torBlocked: false,
})

let element: HTMLAudioElement | null = null
let hls: Hls | null = null
let hooks: AudioEngineHooks | null = null
let current: QueueItem | null = null
/** Согласие действует до следующей смены маршрута. */
let torBypassAccepted = false
let pendingLoad: { item: QueueItem; startAt: number } | null = null
/** Скачанная копия текущего трека — для ExoPlayer, когда приложение свернули. */
let currentNative: string | null = null
let localSource = false

onTorRouteChange(() => {
  torBypassAccepted = false
  if (!current || localSource) return
  const position = pendingStart ?? element?.currentTime ?? audioState.position
  void load(current, position, wantsPlay)
})

/**
 * Звук пошёл бы мимо Tor: hls.js и `<audio>` грузят его окном, не через Tor.
 * На Android окно ходит через Tor само.
 */
function torBlocksAudio(item: QueueItem): boolean {
  if (torBypassAccepted) return false
  // Скачанное играет с диска — в сеть не ходит.
  if (knownLocalCopy(item.url)) return false
  try {
    return useTorStore().mediaBypassesTor
  } catch {
    return routeUnknownWithoutStore()
  }
}
let generation = 0
let sourceEvents: AbortController | null = null
let stopRateWatch: (() => void) | undefined
let pendingStart: number | null = null
let wantsPlay = false
let unregister: (() => void) | null = null
let ticker: ReturnType<typeof setInterval> | null = null

export function setAudioHooks(next: AudioEngineHooks): void {
  hooks = next
}

function payload(): MediaSessionPayload {
  return {
    title: current?.title || t('media.untitled'),
    artist: current?.artist,
    ...(current?.cover ? { artworkUrl: current.cover } : {}),
    duration: audioState.duration,
    position: audioState.position,
    isPlaying: audioState.playing,
    hasQueue: hooks?.hasQueue?.() ?? false,
  }
}

function el(): HTMLAudioElement {
  if (element) return element
  const audio = document.createElement('audio')
  audio.preload = 'auto'
  // Скорость общая с видеоплеерами; новый src сбрасывает её на default —
  // поэтому и defaultPlaybackRate.
  const applyRate = (rate: number): void => {
    audio.defaultPlaybackRate = rate
    audio.playbackRate = rate
  }
  applyRate(playbackRate.value)
  stopRateWatch = watch(playbackRate, applyRate)
  audio.addEventListener('loadedmetadata', () => applyRate(playbackRate.value))
  audio.addEventListener('play', () => {
    if (audio !== element || !current || !wantsPlay) {
      audio.pause()
      return
    }
    audioState.playing = true
    videoPlayerManager.pauseAllExcept(PLAYER_ID)
    void backgroundMediaController.claim(PLAYER_ID, sessionHandle, payload())
  })
  audio.addEventListener('pause', () => {
    if (audio !== element) return
    audioState.playing = false
    videoPlayerManager.onPaused(PLAYER_ID)
    void backgroundMediaController.update(PLAYER_ID, { isPlaying: false })
  })
  audio.addEventListener('waiting', () => {
    if (current && audio === element && !audioState.error) audioState.loading = true
  })
  audio.addEventListener('playing', () => (audioState.loading = false))
  audio.addEventListener('canplay', () => (audioState.loading = false))
  audio.addEventListener('durationchange', () => {
    if (audio !== element || !current || !Number.isFinite(audio.duration)) return
    audioState.duration = audio.duration
    void backgroundMediaController.update(PLAYER_ID, { duration: audioState.duration })
  })
  audio.addEventListener('timeupdate', () => {
    if (audio === element && current && pendingStart === null)
      audioState.position = audio.currentTime
  })
  audio.addEventListener('ended', () => {
    if (audio !== element || !current || pendingStart !== null) return
    audioState.playing = false
    audioState.position = audio.currentTime
    hooks?.onEnded()
  })
  element = audio
  unregister = videoPlayerManager.register(PLAYER_ID, {
    id: PLAYER_ID,
    pause,
    suspendLoad: pause,
    isPlaying: () => !audio.paused,
    element: () => null,
    isStarted: () => !!current,
    isHovered: () => false,
    isFullscreen: () => false,
    isPointerMode: () => false,
    handleHotkey: () => false,
  })
  ticker = setInterval(() => {
    if (!current || audio.paused) return
    hooks?.onProgress?.(current.id, audio.currentTime, audioState.duration)
    void backgroundMediaController.update(PLAYER_ID, {
      position: audio.currentTime,
      isPlaying: true,
    })
  }, 1000)
  return audio
}

const sessionHandle = {
  onPlay: () => void play(),
  onPause: () => pause(),
  onSeekTo: (ms: number) => seek(ms / 1000),
  onStop: () => (hooks?.onStop ? hooks.onStop() : stop()),
  onNext: () => hooks?.onNext(),
  onPrevious: () => hooks?.onPrevious(),
}

function detachHls(): void {
  hls?.destroy()
  hls = null
}

/** Загрузить трек и, если `autoplay`, сразу играть с `startAt` секунд. */
export async function load(item: QueueItem, startAt = 0, autoplay = true): Promise<void> {
  const audio = el()
  const mine = ++generation
  sourceEvents?.abort()
  sourceEvents = new AbortController()
  const { signal } = sourceEvents
  wantsPlay = autoplay
  pendingStart = startAt
  current = item
  pendingLoad = null
  localSource = false
  currentNative = null
  audio.pause()
  detachHls()
  audio.removeAttribute('src')
  audio.load()
  Object.assign(audioState, {
    itemId: item.id,
    playing: false,
    loading: true,
    position: startAt,
    duration: item.duration ?? 0,
    error: null,
    torBlocked: false,
  })
  // Android ждёт именно прокси WebView. Согласие на прямое воспроизведение
  // относится только к обычному режиму медиа на компьютере.
  const tor = getActivePinia() && useTorStore()
  if (tor?.windowBlocked && !knownLocalCopy(item.url)) {
    const cancel = watch(
      () => tor.windowBlocked,
      (blocked) => {
        if (!blocked && !signal.aborted) void load(item, pendingStart ?? startAt, wantsPlay)
      }
    )
    signal.addEventListener('abort', () => cancel(), { once: true })
    return
  }
  if (torBlocksAudio(item)) {
    pendingLoad = { item, startAt }
    Object.assign(audioState, { loading: false, torBlocked: true })
    return
  }

  let sources: Awaited<ReturnType<typeof getVideoSourcesFromUrl>>
  try {
    sources = await getVideoSourcesFromUrl(item.url)
  } catch (e) {
    if (mine !== generation) return
    log.warn('no sources', item.url, e)
    audioState.loading = false
    audioState.error = t('media.trackUnavailable')
    return
  }
  if (mine !== generation) return
  if (!sources.local && !torBypassAccepted && tor?.mediaBypassesTor) {
    pendingLoad = { item, startAt }
    Object.assign(audioState, { loading: false, torBlocked: !tor.windowBlocked })
    return
  }
  localSource = !!sources.local
  currentNative = sources.nativeUrl ?? null

  const start = (): void => {
    if (signal.aborted || pendingStart === null) return
    if (pendingStart > 0) audio.currentTime = pendingStart
    pendingStart = null
    if (wantsPlay) void play()
  }

  const progressive = sources.progressiveUrl
  const playlist = sources.hlsPlaylistUrl
  function fail() {
    if (signal.aborted) return
    audioState.loading = false
    audioState.error = t('media.trackUnavailable')
  }
  function direct(url: string, fallback = false) {
    if (signal.aborted) return
    pendingStart ??= audioState.position
    detachHls()
    audio.addEventListener('loadedmetadata', start, { once: true, signal })
    audio.addEventListener(
      'error',
      () => {
        if (fallback && progressive) direct(progressive)
        else fail()
      },
      { once: true, signal }
    )
    audio.src = url
    audio.load()
  }
  if (playlist && Hls.isSupported()) {
    const instance = new Hls({ enableWorker: true, maxBufferLength: 120, ...HLS_LOAD_POLICY })
    hls = instance
    instance.on(Hls.Events.MANIFEST_PARSED, start)
    instance.on(Hls.Events.ERROR, (_e, data) => {
      if (!data.fatal || mine !== generation || instance !== hls) return
      log.warn('hls fatal', data.details)
      if (progressive) direct(progressive)
      else fail()
    })
    instance.loadSource(playlist)
    instance.attachMedia(audio)
    return
  }
  if (playlist && audio.canPlayType('application/vnd.apple.mpegurl')) direct(playlist, true)
  else if (progressive) direct(progressive)
  else fail()
}

export async function play(): Promise<void> {
  if (!current || audioState.torBlocked) return
  if (audioState.error) return load(current, audioState.position)
  wantsPlay = true
  if (pendingStart !== null) return
  const audio = el()
  try {
    await audio.play()
  } catch (e) {
    // Пауза раньше, чем звук пошёл, — не сбой.
    if (e instanceof DOMException && e.name === 'AbortError') return
    log.warn('play failed', e)
  }
}

export function pause(): void {
  wantsPlay = false
  element?.pause()
}

export function toggle(): void {
  if (audioState.torBlocked) return
  if (!element || element.paused) void play()
  else pause()
}

/** Человек согласился, что звук пойдёт мимо Tor: грузим отложенный трек. */
export function acceptTorBypass(): void {
  if (!pendingLoad || (getActivePinia() && useTorStore().windowBlocked)) return
  torBypassAccepted = true
  const pending = pendingLoad
  pendingLoad = null
  if (pending && current?.id === pending.item.id)
    void load(pending.item, pendingStart ?? pending.startAt, wantsPlay)
}

export function seek(seconds: number): void {
  if (!element) return
  const max = audioState.duration || element.duration || 0
  const position = Math.max(0, max > 0 ? Math.min(seconds, max) : seconds)
  if (pendingStart !== null) {
    pendingStart = position
    audioState.position = position
    return
  }
  element.currentTime = position
  audioState.position = element.currentTime
}

/** Закрыли мини-плеер: тишина и никакого системного плеера. */
export function stop(): void {
  generation++
  sourceEvents?.abort()
  sourceEvents = null
  pendingStart = null
  currentNative = null
  wantsPlay = false
  current = null
  pendingLoad = null
  element?.pause()
  detachHls()
  element?.removeAttribute('src')
  element?.load()
  Object.assign(audioState, {
    itemId: null,
    playing: false,
    loading: false,
    position: 0,
    duration: 0,
    error: null,
    torBlocked: false,
  })
  void backgroundMediaController.release(PLAYER_ID)
}

/** Отпустить элемент и подписки при закрытии оболочки. */
export function disposeAudioEngine(): void {
  stop()
  stopRateWatch?.()
  stopRateWatch = undefined
  if (ticker) clearInterval(ticker)
  ticker = null
  unregister?.()
  unregister = null
  element = null
  hooks = null
}

/** Элемент — для нативной передачи звука на Android (src и место). */
export function audioElement(): HTMLAudioElement | null {
  return element
}

export function currentHlsUrl(): string | null {
  return hls?.url ?? null
}

/** Адрес скачанной копии текущего трека для ExoPlayer (Android); null — копии нет. */
export function currentNativeUrl(): string | null {
  return currentNative
}

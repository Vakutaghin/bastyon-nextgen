import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import { ref } from 'vue'

import { BackgroundMedia } from '@/plugins/background-media'

/**
 * Singleton that owns the global media session — the foreground notification
 * (Android) + navigator.mediaSession (web/iOS). At most one player is
 * "claimed" at a time; native control events route only to that player.
 *
 * Lives outside of the Vue tree so that mounting/unmounting individual
 * <VideoPlayer> components doesn't churn native listeners.
 */

export interface MediaSessionPayload {
  title: string
  artist?: string
  artworkUrl?: string
  duration?: number
  position?: number
  isPlaying?: boolean
  playbackSpeed?: number
  /** Есть соседние треки: в уведомлении Android — «предыдущий» и «следующий». */
  hasQueue?: boolean
}

export interface ActivePlayerHandle {
  onPlay: () => void
  onPause: () => void
  onSeekTo: (positionMs: number) => void
  onStop: () => void
  /** Очередь проигрывания (мини-плеер): кнопки «следующий» и «предыдущий». */
  onNext?: () => void
  onPrevious?: () => void
}

const platform = Capacitor.getPlatform()
export const isAndroidNative =
  platform === 'android' && Capacitor.isPluginAvailable('BackgroundMedia')

/**
 * Приложение свёрнуто или экран погашен (Android). Capacitor сообщает об этом
 * сразу, а страница становится скрытой (`visibilitychange`) через несколько
 * секунд — и тогда же Chromium ставит видео на паузу. По этому сигналу звук
 * ролика уходит в нативный плеер (use-background-playback).
 */
export const appInBackground = ref(false)
let appStateWatched = false

export function watchAppState(): void {
  if (appStateWatched || !isAndroidNative) return
  appStateWatched = true
  void import('@capacitor/app')
    .then(({ App }) =>
      App.addListener('appStateChange', ({ isActive }) => {
        appInBackground.value = !isActive
      })
    )
    .catch((err) => {
      console.warn('appStateChange listener failed:', err)
      appStateWatched = false
    })
}

let activePlayerId: string | null = null
let activeHandle: ActivePlayerHandle | null = null
let nativeListeners: PluginListenerHandle[] = []
let listenersAttached = false
let sessionPayload: MediaSessionPayload | null = null

function route(fn: 'onPlay' | 'onPause' | 'onStop' | 'onNext' | 'onPrevious'): void
function route(fn: 'onSeekTo', positionMs: number): void
function route(fn: keyof ActivePlayerHandle, positionMs?: number): void {
  if (!activeHandle) return
  if (fn === 'onSeekTo') {
    activeHandle.onSeekTo(positionMs ?? 0)
  } else {
    activeHandle[fn]?.()
  }
}

const attachNativeListenersOnce = async () => {
  if (listenersAttached || !isAndroidNative) return
  listenersAttached = true
  try {
    const onPlay = await BackgroundMedia.addListener('play', () => route('onPlay'))
    const onPause = await BackgroundMedia.addListener('pause', () => route('onPause'))
    const onSeekTo = await BackgroundMedia.addListener('seekTo', (e: { positionMs: number }) =>
      route('onSeekTo', e.positionMs)
    )
    const onStop = await BackgroundMedia.addListener('stop', () => route('onStop'))
    const onNext = await BackgroundMedia.addListener('next', () => route('onNext'))
    const onPrevious = await BackgroundMedia.addListener('previous', () => route('onPrevious'))
    nativeListeners = [onPlay, onPause, onSeekTo, onStop, onNext, onPrevious]
  } catch (err) {
    console.warn('BackgroundMedia listener attach failed:', err)
    listenersAttached = false
  }
}

/**
 * Текущая позиция для относительной перемотки (S28).
 *
 * Обработчики ±10 с ставятся один раз в `claim()`, поэтому замыкание с
 * `payload.position` держало позицию МОМЕНТА claim'а: кнопка на lock screen
 * через десять минут просмотра отматывала не «на 10 секунд назад», а к началу.
 * Берём из общего `sessionPayload`, который обновляет ticker.
 */
const currentPositionMs = (): number => (sessionPayload?.position || 0) * 1000

const setupMediaSessionApi = (payload: MediaSessionPayload, handle: ActivePlayerHandle) => {
  if (!('mediaSession' in navigator)) return
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: payload.title,
      artist: payload.artist || '',
      artwork: payload.artworkUrl
        ? [{ src: payload.artworkUrl, sizes: '512x512', type: 'image/jpeg' }]
        : [],
    })
  } catch {
    /* older browsers */
  }

  const safeSet = (name: MediaSessionAction, cb: MediaSessionActionHandler | null) => {
    try {
      navigator.mediaSession.setActionHandler(name, cb)
    } catch {
      /* unsupported action */
    }
  }

  safeSet('play', () => handle.onPlay())
  safeSet('pause', () => handle.onPause())
  safeSet('seekto', (details) => {
    if (typeof details.seekTime === 'number') handle.onSeekTo(details.seekTime * 1000)
  })
  safeSet('seekbackward', (details) => {
    const delta = (details.seekOffset || 10) * 1000
    handle.onSeekTo(Math.max(0, currentPositionMs() - delta))
  })
  safeSet('seekforward', (details) => {
    const delta = (details.seekOffset || 10) * 1000
    const durationMs = (sessionPayload?.duration || 0) * 1000
    const next = currentPositionMs() + delta
    handle.onSeekTo(durationMs > 0 ? Math.min(next, durationMs) : next)
  })
  safeSet('stop', () => handle.onStop())
  // Без очереди кнопок нет: иначе система рисует их и ничего не происходит.
  safeSet('nexttrack', handle.onNext ? () => handle.onNext?.() : null)
  safeSet('previoustrack', handle.onPrevious ? () => handle.onPrevious?.() : null)
}

const updateMediaSessionState = (payload: MediaSessionPayload) => {
  if (!('mediaSession' in navigator)) return
  navigator.mediaSession.playbackState = payload.isPlaying ? 'playing' : 'paused'
  try {
    navigator.mediaSession.setPositionState?.({
      duration: payload.duration || 0,
      playbackRate: payload.playbackSpeed || 1,
      position: Math.min(payload.position || 0, payload.duration || 0),
    })
  } catch {
    /* setPositionState rejects on zero duration */
  }
}

const clearMediaSessionApi = () => {
  if (!('mediaSession' in navigator)) return
  navigator.mediaSession.metadata = null
  navigator.mediaSession.playbackState = 'none'
  ;[
    'play',
    'pause',
    'seekto',
    'seekbackward',
    'seekforward',
    'stop',
    'nexttrack',
    'previoustrack',
  ].forEach((a) => {
    try {
      navigator.mediaSession.setActionHandler(a as MediaSessionAction, null)
    } catch {
      /* ignore */
    }
  })
}

export const backgroundMediaController = {
  /**
   * Claim the global session for this player. Subsequent claim() from
   * another player transparently steals ownership — the previous player
   * receives no callback (its own onPause/onStop are how it learned to
   * pause; the new owner just takes over the notification).
   */
  async claim(playerId: string, handle: ActivePlayerHandle, payload: MediaSessionPayload) {
    activePlayerId = playerId
    activeHandle = handle
    sessionPayload = payload
    await attachNativeListenersOnce()
    setupMediaSessionApi(payload, handle)
    if (isAndroidNative) {
      try {
        await BackgroundMedia.start(payload)
      } catch (err) {
        console.warn('BackgroundMedia.start failed:', err)
      }
    }
    updateMediaSessionState(payload)
  },

  /**
   * Update playback state (called frequently — once a second from the
   * position ticker and on every play/pause/seek).
   */
  async update(playerId: string, patch: Partial<MediaSessionPayload>) {
    if (activePlayerId !== playerId || !sessionPayload) return
    sessionPayload = { ...sessionPayload, ...patch }
    if (isAndroidNative) {
      try {
        await BackgroundMedia.update(sessionPayload)
      } catch (err) {
        console.warn('BackgroundMedia.update failed:', err)
      }
    }
    updateMediaSessionState(sessionPayload)
  },

  /**
   * Release the session. No-op if another player has already claimed it.
   */
  async release(playerId: string) {
    if (activePlayerId !== playerId) return
    activePlayerId = null
    activeHandle = null
    sessionPayload = null
    clearMediaSessionApi()
    if (isAndroidNative) {
      try {
        await BackgroundMedia.stop()
      } catch (err) {
        console.warn('BackgroundMedia.stop failed:', err)
      }
    }
  },

  /**
   * Check whether this player currently owns the session.
   */
  owns(playerId: string): boolean {
    return activePlayerId === playerId
  },
}

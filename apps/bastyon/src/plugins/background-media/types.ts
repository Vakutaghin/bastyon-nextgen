import type { PluginListenerHandle } from '@capacitor/core'

export interface BackgroundMediaStartOptions {
  /** Track title shown on the lock screen. */
  title: string
  /** Author / channel name shown below the title. */
  artist?: string
  /** Remote URL to use as artwork (album art / poster). */
  artworkUrl?: string
  /** Total track length in seconds. */
  duration?: number
  /** Initial position in seconds. */
  position?: number
  /** Whether playback starts in the playing state. */
  isPlaying?: boolean
  /** Playback rate (1.0 = normal). */
  playbackSpeed?: number
  /** Мини-плеер с очередью: в уведомлении «предыдущий» и «следующий» вместо перемотки. */
  hasQueue?: boolean
}

export type BackgroundMediaUpdateOptions = Partial<BackgroundMediaStartOptions>

/** Звук ролика в нативном плеере службы, пока приложение свёрнуто. */
export interface BackgroundMediaNativeOptions extends BackgroundMediaStartOptions {
  /** HLS-плейлист или файл ролика (http/https); скачанный — `file://` с диска. */
  url: string
  /** 0…1; 0 — ролик был без звука. */
  volume?: number
  /**
   * Очередь мини-плеера, первым — текущий трек (его же `url`). Свёрнутое
   * приложение следующий трек само не включит — ExoPlayer переключает их сам.
   */
  queue?: BackgroundMediaQueueItem[]
  sleepAtMs?: number
  /** Конец главы в мс, -1 означает конец записи. */
  sleepPositionMs?: number
}

export interface BackgroundMediaQueueItem {
  url: string
  title: string
  artist?: string
  artworkUrl?: string
  durationMs?: number
}

export interface BackgroundMediaNativeState {
  /** Нативный плеер играл (false — его уже остановили из уведомления). */
  active: boolean
  /** Где остановился, секунды. */
  position?: number
  isPlaying?: boolean
  /** Номер трека в переданной очереди, где ExoPlayer остановился. */
  index?: number
  slept?: boolean
}

export interface BackgroundMediaSeekEvent {
  positionMs: number
}

/**
 * Native control surface for background media playback.
 *
 * On Android this owns a foreground service + MediaSession; on iOS the
 * plumbing relies on UIBackgroundModes + AVAudioSession (and the JS still
 * publishes navigator.mediaSession metadata directly). On web the plugin
 * is a no-op.
 */
export interface BackgroundMediaPlugin {
  start(options: BackgroundMediaStartOptions): Promise<void>
  update(options: BackgroundMediaUpdateOptions): Promise<void>
  stop(): Promise<void>
  /** Android: свернули — звук играет ExoPlayer службы (WebView видео в фоне не играет). */
  playNative(options: BackgroundMediaNativeOptions): Promise<void>
  /** Android: вернулись — забрать у ExoPlayer позицию и остановить его. */
  stopNative(): Promise<BackgroundMediaNativeState>
  isSupported(): Promise<{ supported: boolean }>

  addListener(
    eventName: 'play' | 'pause' | 'stop' | 'next' | 'previous',
    cb: () => void
  ): Promise<PluginListenerHandle>
  addListener(
    eventName: 'seekTo',
    cb: (event: BackgroundMediaSeekEvent) => void
  ): Promise<PluginListenerHandle>
}

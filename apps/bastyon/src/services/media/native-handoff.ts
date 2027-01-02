// Android: приложение свернули, а мини-плеер играет. Свёрнутое приложение
// следующий трек само не включит, поэтому звук и остаток очереди уходят в
// ExoPlayer службы (MediaPlaybackService): он переключает треки сам, а в
// уведомлении — «предыдущий» и «следующий». Вернулись — мини-плеер продолжает
// с того трека и места, где остановился ExoPlayer.
//
// Адреса потоков (HLS с PeerTube) резолвятся заранее, пока трек играет: в
// момент сворачивания ждать сеть нельзя — Chromium скоро ставит страницу на паузу.

import { BackgroundMedia, type BackgroundMediaQueueItem } from '@/plugins/background-media'
import {
  appInBackground,
  isAndroidNative,
  watchAppState,
} from '@/services/media/background-media-controller'
import { getVideoSourcesFromUrl } from '@/helpers/api/peertube-url'
import * as engine from '@/services/media/audio-engine'
import { playbackRate } from '@/services/media/playback-rate'
import type { QueueItem } from '@/stores/playback-queue-store'
import { logger } from '@/services/logger'
import { onScopeDispose, watch } from 'vue'

const log = logger.scope('[native-handoff]')

/** Сколько треков вперёд отдать ExoPlayer. */
const NATIVE_QUEUE = 30
/** Сколько ждать адреса, которых ещё нет: дальше очередь обрезается. */
const RESOLVE_WAIT_MS = 1500
/** Сколько следующих треков резолвить заранее. */
const PREFETCH = 5

const resolved = new Map<string, string>()

async function streamUrl(item: QueueItem): Promise<string | null> {
  const known = resolved.get(item.url)
  if (known) return known
  const sources = await getVideoSourcesFromUrl(item.url)
  // Скачанный трек ExoPlayer берёт файлом с диска.
  const url = sources.nativeUrl ?? sources.hlsPlaylistUrl ?? sources.progressiveUrl
  if (url) resolved.set(item.url, url)
  return url
}

/**
 * Заранее — адреса следующих в очереди (кэш PeerTube и свой): треков для
 * мини-плеера, роликов и треков для очереди роликов (страница поста).
 */
export function prefetchStreams(upcoming: readonly QueueItem[], count = PREFETCH): void {
  if (!isAndroidNative) return
  for (const item of upcoming.slice(0, count)) {
    if (!resolved.has(item.url)) void streamUrl(item).catch(() => null)
  }
}

/**
 * Хвост очереди для ExoPlayer — без ожидания сети: следующие подряд, чьи
 * адреса уже известны (prefetchStreams), до первого неизвестного.
 */
export function resolvedTail(
  upcoming: readonly QueueItem[],
  limit = NATIVE_QUEUE - 1
): BackgroundMediaQueueItem[] {
  const tail: BackgroundMediaQueueItem[] = []
  for (const item of upcoming) {
    const url = resolved.get(item.url)
    if (!url || tail.length >= limit) break
    tail.push({
      url,
      title: item.title,
      artist: item.artist,
      ...(item.cover ? { artworkUrl: item.cover } : {}),
      ...(item.duration ? { durationMs: Math.round(item.duration * 1000) } : {}),
    })
  }
  return tail
}

export interface HandoffQueue {
  current: QueueItem | null
  upcoming: QueueItem[]
  position: number
  generation: number
}

/**
 * Включить передачу. `onReturn(index, position, playing)` — вызвать, когда
 * приложение вернулось: index — сколько треков ExoPlayer прошёл вперёд.
 */
export function useNativeHandoff(
  queue: HandoffQueue,
  onReturn: (advanced: number, position: number, playing: boolean) => void,
  sleep?: import('@/features/media/use-sleep-timer').SleepTimer
): void {
  if (!isAndroidNative) return
  watchAppState()
  // Ответ с номером трека имеет смысл только для переданного порядка записей.
  let revision = 0
  let active: { matches: () => boolean; count: number } | null = null
  function cancel() {
    revision++
    if (!active) return
    active = null
    void BackgroundMedia.stopNative().catch(() => null)
  }
  onScopeDispose(cancel)
  watch([() => queue.generation, () => queue.current?.id], cancel)

  async function handOff(): Promise<void> {
    const current = queue.current
    const audio = engine.audioElement()
    if (!current || current.type !== 'audio' || !audio || !engine.audioState.playing) return
    const currentUrl =
      engine.currentNativeUrl() ??
      engine.currentHlsUrl() ??
      (/^https?:/.test(audio.currentSrc) ? audio.currentSrc : null)
    if (!currentUrl) return

    // Подряд идущие треки после текущего: на ролике очередь для ExoPlayer кончается.
    const next: QueueItem[] = []
    for (const item of queue.upcoming) {
      if (item.type !== 'audio' || next.length >= NATIVE_QUEUE - 1) break
      next.push(item)
    }
    const attempt = ++revision
    const generation = queue.generation
    const positionInQueue = queue.position
    const matches = () =>
      attempt === revision &&
      queue.generation === generation &&
      queue.current?.id === current.id &&
      queue.position === positionInQueue &&
      next.every((item, i) => queue.upcoming[i]?.id === item.id)
    const urls = await Promise.race([
      Promise.all(next.map((item) => streamUrl(item).catch(() => null))),
      new Promise<(string | null)[]>((resolve) =>
        setTimeout(
          () => resolve(next.map((item) => resolved.get(item.url) ?? null)),
          RESOLVE_WAIT_MS
        )
      ),
    ])
    const tail: BackgroundMediaQueueItem[] = []
    for (let i = 0; i < next.length; i++) {
      const url = urls[i]
      if (!url) break
      const item = next[i]!
      tail.push({
        url,
        title: item.title,
        artist: item.artist,
        ...(item.cover ? { artworkUrl: item.cover } : {}),
        ...(item.duration ? { durationMs: Math.round(item.duration * 1000) } : {}),
      })
    }
    // Пока ждали адреса, вернулись в приложение — ничего не передаём.
    if (!appInBackground.value || !matches() || !engine.audioState.playing) return

    active = { matches, count: tail.length + 1 }
    const position = audio.currentTime
    engine.pause()
    try {
      await BackgroundMedia.playNative({
        ...sleep?.nativeOptions(),
        url: currentUrl,
        title: current.title,
        artist: current.artist,
        ...(current.cover ? { artworkUrl: current.cover } : {}),
        duration: engine.audioState.duration,
        position,
        isPlaying: true,
        volume: audio.muted ? 0 : audio.volume,
        playbackSpeed: playbackRate.value,
        queue: [
          {
            url: currentUrl,
            title: current.title,
            artist: current.artist,
            ...(current.cover ? { artworkUrl: current.cover } : {}),
            durationMs: Math.round(engine.audioState.duration * 1000),
          },
          ...tail,
        ],
      })
    } catch (e) {
      log.warn('playNative failed', e)
      if (active?.matches !== matches) return
      active = null
      if (matches()) void engine.play()
    }
  }

  async function takeBack(): Promise<void> {
    if (!active) return
    const { matches, count } = active
    active = null
    const state = await BackgroundMedia.stopNative().catch(() => null)
    if (!state?.active || !matches()) return
    const index = state.index ?? 0
    if (!Number.isInteger(index) || index < 0 || index >= count) return
    if (state.slept) sleep?.cancel()
    onReturn(index, state.position ?? 0, !!state.isPlaying)
  }

  watch(appInBackground, (background) => {
    if (background) void handOff()
    else if (active) void takeBack()
    else revision++
  })
}

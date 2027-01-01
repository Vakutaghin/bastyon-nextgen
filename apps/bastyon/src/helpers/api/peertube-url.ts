// Удобные композиторы и URL-helpers для PeerTube. Парсер и API — в отдельных файлах
// (peertube-parser.ts, peertube-api.ts). Этот файл оставлен как barrel для совместимости
// со старыми импортами `@/helpers/api/peertube-url`.

import { parsePeerTubeUrl } from './peertube-parser'
import { getPeerTubeVideoInfo, videoPlaylist, type PeerTubeVideoInfo } from './peertube-api'
import { offlineFileUrl, offlineSources } from '@/services/offline-video/offline-lookup'
import { preferredQuality } from '@/services/media/video-quality'

// Re-exports для обратной совместимости с импортёрами.
export { parsePeerTubeUrl } from './peertube-parser'
export type { PeerTubeUrl } from './peertube-parser'
export { getPeerTubeVideoInfo, PeerTubeFetchError } from './peertube-api'
export type { PeerTubeVideoInfo, PeerTubeFetchErrorCode } from './peertube-api'

/**
 * Извлекает HLS плейлист URL из информации о видео.
 *
 * Приоритет:
 *  1. streamingPlaylists[0].playlistUrl (HLS плейлист).
 *  2. files[0].fileUrl (прямой видеофайл, не HLS) — fallback.
 */
export function getHlsPlaylistUrl(videoInfo: PeerTubeVideoInfo): string | null {
  if (!videoInfo) return null

  if (
    videoInfo.streamingPlaylists &&
    Array.isArray(videoInfo.streamingPlaylists) &&
    videoInfo.streamingPlaylists.length > 0
  ) {
    const playlist = videoPlaylist(videoInfo)
    if (playlist?.playlistUrl) return playlist.playlistUrl
  }

  if (videoInfo.files && Array.isArray(videoInfo.files) && videoInfo.files.length > 0) {
    const file = videoInfo.files[0]
    if (file?.fileUrl) return file.fileUrl
  }

  return null
}

/** Тяжелее целый файл не берём, какое бы качество ни выбрали. */
const PROGRESSIVE_MAX = 720

/** Кандидат для прогрессивного воспроизведения: прямой файл + его высота (для выбора). */
interface ProgressiveCandidate {
  height: number
  url: string
}

/**
 * Файл HLS-копии — рядом с её плейлистом. Архив и зеркала хранят ролик как
 * копию (redundancy): плейлист лежит у них, а `fileUrl` по-прежнему указывает
 * на исходную ноду, которой может уже не быть. Файлы копии называются так же.
 */
export function besidePlaylist(fileUrl: string, playlistUrl: string | undefined): string {
  if (!playlistUrl) return fileUrl
  try {
    const file = new URL(fileUrl)
    const playlist = new URL(playlistUrl)
    if (file.host === playlist.host) return fileUrl
    const name = file.pathname.slice(file.pathname.lastIndexOf('/') + 1)
    return name ? new URL(name, playlist).href : fileUrl
  } catch {
    return fileUrl
  }
}

/** Собирает все прямые файлы (mp4) из top-level `files` и из `streamingPlaylists[].files`. */
function collectProgressiveFiles(videoInfo: PeerTubeVideoInfo): ProgressiveCandidate[] {
  const out: ProgressiveCandidate[] = []
  const push = (files: PeerTubeVideoInfo['files'], playlistUrl?: string): void => {
    if (!Array.isArray(files)) return
    for (const f of files) {
      if (f?.fileUrl) {
        out.push({ height: f.resolution?.id ?? 0, url: besidePlaylist(f.fileUrl, playlistUrl) })
      }
    }
  }
  push(videoInfo.files)
  if (Array.isArray(videoInfo.streamingPlaylists)) {
    for (const pl of videoInfo.streamingPlaylists) push(pl?.files, pl?.playlistUrl)
  }
  return out
}

/**
 * Прямой URL прогрессивного видеофайла (mp4) — для fallback, когда HLS фатально не
 * воспроизводится. Берётся из той же ноды (данные уже в ответе API, отдельная инфра не нужна).
 *
 * Выбор: наибольшее разрешение ≤ 720p (баланс качество/вес для аварийного пути),
 * а если в плеере выбрано качество ниже — не выше него: целый файл качается
 * одной дорожкой и сам на медленной сети не понизится. Все выше предела —
 * наименьшее известное; иначе первый доступный файл.
 */
export function getProgressiveVideoUrl(videoInfo: PeerTubeVideoInfo): string | null {
  const limit = Math.min(preferredQuality.value ?? PROGRESSIVE_MAX, PROGRESSIVE_MAX)
  if (!videoInfo) return null
  const files = collectProgressiveFiles(videoInfo)
  const first = files[0]
  if (!first) return null

  const withinLimit = files.filter((f) => f.height > 0 && f.height <= limit)
  if (withinLimit.length > 0) {
    return withinLimit.reduce((best, f) => (f.height > best.height ? f : best)).url
  }

  const known = files.filter((f) => f.height > 0)
  if (known.length > 0) {
    return known.reduce((min, f) => (f.height < min.height ? f : min)).url
  }

  return first.url
}

/**
 * URL превьюшки видео. Приоритет: thumbnailUrl → thumbnailPath → previewUrl → previewPath →
 * fallback по стандартному паттерну PeerTube /static/thumbnails/{uuid}.jpg.
 * Относительные пути достраиваются через `host`.
 */
export function getVideoThumbnailUrl(videoInfo: PeerTubeVideoInfo, host: string): string | null {
  if (!videoInfo || !host) return null

  const resolveAgainstHost = (path: string): string => {
    if (path.startsWith('http://') || path.startsWith('https://')) return path
    return `https://${host}${path.startsWith('/') ? '' : '/'}${path}`
  }

  if (videoInfo.thumbnailUrl) return resolveAgainstHost(videoInfo.thumbnailUrl)
  if (videoInfo.thumbnailPath) return resolveAgainstHost(videoInfo.thumbnailPath)
  if (videoInfo.previewUrl) return resolveAgainstHost(videoInfo.previewUrl)
  if (videoInfo.previewPath) return resolveAgainstHost(videoInfo.previewPath)

  // Fallback на стандартный паттерн PeerTube.
  if (videoInfo.uuid) return `https://${host}/static/thumbnails/${videoInfo.uuid}.jpg`

  return null
}

/** Обложка ролика и его пропорции из того же описания. */
export interface VideoPoster {
  url: string | null
  /** Ширина к высоте; `null` — сервер не знает (старый ролик) или ролик скачан. */
  aspectRatio: number | null
}

/**
 * Обложка и пропорции ролика из PeerTube URL (parser + API). По пропорциям
 * плеер строит рамку до запуска: вертикальный ролик — вертикальной рамкой.
 * Бросает Error если URL неверный или видео не найдено.
 */
export async function getVideoPosterFromUrl(peertubeUrl: string): Promise<VideoPoster> {
  const parsed = parsePeerTubeUrl(peertubeUrl)
  if (!parsed) throw new Error(`Invalid PeerTube URL: ${peertubeUrl}`)

  // Скачанный ролик — обложка с диска, без сети.
  const local = await offlineFileUrl(peertubeUrl, 'thumb.jpg')
  if (local) return { url: local, aspectRatio: null }

  const videoInfo = await getPeerTubeVideoInfo(parsed.host, parsed.videoId)
  const ratio = Number(videoInfo.aspectRatio)
  return {
    url: getVideoThumbnailUrl(videoInfo, videoInfo.servedBy ?? parsed.host),
    aspectRatio: Number.isFinite(ratio) && ratio > 0 ? ratio : null,
  }
}

/**
 * Получает URL превьюшки напрямую из PeerTube URL (parser + API + thumbnail extract).
 * Бросает Error если URL неверный или видео не найдено.
 */
export async function getVideoThumbnailFromUrl(peertubeUrl: string): Promise<string | null> {
  return (await getVideoPosterFromUrl(peertubeUrl)).url
}

/**
 * Получает HLS плейлист URL напрямую из PeerTube URL (parser + API + HLS extract).
 * Бросает Error если URL неверный или видео не найдено.
 */
export async function getHlsPlaylistFromUrl(peertubeUrl: string): Promise<string | null> {
  const parsed = parsePeerTubeUrl(peertubeUrl)
  if (!parsed) throw new Error(`Invalid PeerTube URL: ${peertubeUrl}`)

  const videoInfo = await getPeerTubeVideoInfo(parsed.host, parsed.videoId)
  return getHlsPlaylistUrl(videoInfo)
}

export interface PeerVideoSource {
  playlistUrl: string
  hashesUrl: string
  trackers: string[]
}

export function peerVideoSource(info: PeerTubeVideoInfo): PeerVideoSource | undefined {
  const playlist = videoPlaylist(info)
  // Archive placeholders can say Public even when the original record is missing.
  if (
    info.videoBrief ||
    info.privacy?.id !== 1 ||
    info.isLive !== false ||
    !playlist?.segmentsSha256Url
  )
    return
  if (!Array.isArray(info.trackerUrls)) return
  const trackers: string[] = []
  for (const raw of info.trackerUrls) {
    if (typeof raw !== 'string') continue
    try {
      const url = new URL(raw)
      if (
        url.protocol === 'wss:' &&
        url.hostname &&
        !url.username &&
        !url.password &&
        !url.hash &&
        !trackers.includes(url.href)
      )
        trackers.push(url.href)
    } catch {
      /* Ignore malformed tracker entries. */
    }
  }
  if (!trackers.length) return
  try {
    const master = new URL(playlist.playlistUrl)
    const hashes = new URL(playlist.segmentsSha256Url, master)
    if (master.protocol !== 'https:' || hashes.protocol !== 'https:') return
    return { playlistUrl: playlist.playlistUrl, hashesUrl: hashes.href, trackers }
  } catch {
    return
  }
}

/** Источники воспроизведения для плеера: настоящий HLS-плейлист и прогрессивный mp4-fallback. */
export interface VideoSources {
  local?: boolean
  peers?: PeerVideoSource
  /** URL HLS-плейлиста (.m3u8). null, если на ноде нет HLS-варианта. */
  hlsPlaylistUrl: string | null
  /** Прямой mp4 на той же ноде — fallback, если HLS не воспроизводится. null, если нет файлов. */
  progressiveUrl: string | null
  /**
   * Скачанная копия для нативного плеера (ExoPlayer фонового звука на
   * Android). Есть только у скачанного; тогда `progressiveUrl` — та же копия
   * для страницы.
   */
  nativeUrl?: string | null
}

/**
 * Источники видео из PeerTube URL за один сетевой запрос (parser + API + извлечение обоих URL).
 * У скачанного ролика — его локальная копия, без сети.
 *
 * В отличие от {@link getHlsPlaylistFromUrl}, чётко разделяет HLS (только `streamingPlaylists`)
 * и прогрессивный mp4 — чтобы плеер мог деградировать с HLS на прямой файл, а не кормить
 * mp4 в hls.js (что сломало бы воспроизведение).
 *
 * Бросает Error если URL неверный или видео не найдено.
 */
export async function getVideoSourcesFromUrl(peertubeUrl: string): Promise<VideoSources> {
  const parsed = parsePeerTubeUrl(peertubeUrl)
  if (!parsed) throw new Error(`Invalid PeerTube URL: ${peertubeUrl}`)

  // Скачанная копия важнее сети и при живой сети: без запроса к ноде и без
  // трафика. Играет как прямой mp4.
  const local = await offlineSources(peertubeUrl)
  if (local)
    return {
      local: true,
      hlsPlaylistUrl: null,
      progressiveUrl: local.url,
      nativeUrl: local.nativeUrl,
    }

  const videoInfo = await getPeerTubeVideoInfo(parsed.host, parsed.videoId)
  const hlsPlaylistUrl = videoPlaylist(videoInfo)?.playlistUrl ?? null
  return {
    hlsPlaylistUrl,
    // Выбор качества мог измениться, пока играл HLS.
    get progressiveUrl() {
      return getProgressiveVideoUrl(videoInfo)
    },
    peers: peerVideoSource(videoInfo),
  }
}

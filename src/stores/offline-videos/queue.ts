import type { Ref } from 'vue'
import type {
  OfflineBackend,
  OfflineItem,
  OfflineUsage,
  OfflineMeta,
} from '@/services/offline-video/types'
import { offlineVideoKey } from '@/services/offline-video/offline-lookup'
import type { OfflineQualityPref } from '../offline-videos-store'
import { getPeerTubeCaptions, getPeerTubeVideoInfo } from '@/helpers/api/peertube-api'
import { parsePeerTubeUrl } from '@/helpers/api/peertube-url'
import type { PeerTubeVideoInfo } from '@/helpers/api/peertube-url'
import { batchRows, mapLimit, type OfflineBatchRow } from '@/services/offline-video/offline-batch'
import {
  buildOfflineJob,
  isProcessing,
  offlineQualities,
  pickQuality,
  type OfflineQuality,
  type OfflineSource,
} from '@/services/offline-video/offline-job'
import { logger } from '@/services/logger'

const log = logger.scope('[offline-videos]')

/** Что показать в листе выбора качества. */
export interface OfflineChoice {
  source: OfflineSource
  info: PeerTubeVideoInfo
  qualities: OfflineQuality[]
  /** Свободно на диске, байт; null — не узнать. */
  free: number | null
}

/** Пачка роликов (коллекция, плейлист) для листа выбора качества. */
export interface OfflineBatch {
  choices: OfflineChoice[]
  rows: OfflineBatchRow[]
  /** Свободно на диске, байт; null — не узнать. */
  free: number | null
  /** Уже были на устройстве у другого аккаунта — дописали себя. */
  claimed: number
  /** Ещё обрабатываются или сервер не ответил. */
  skipped: number
}

/** Сколько описаний пачки разом спрашивать у серверов. */
const BATCH_INFO_PARALLEL = 4

export type OfflinePrepareResult =
  | { kind: 'ready'; choice: OfflineChoice }
  | { kind: 'processing' }
  | { kind: 'unavailable' }

interface QueueContext {
  account: Readonly<Ref<string | null>>
  backend: () => Promise<OfflineBackend>
  put: (item: OfflineItem, id: string) => void
  usage: Ref<OfflineUsage | null>
  qualityPref: Ref<OfflineQualityPref>
  itemFor: (url: string) => OfflineItem | null
  mineFor: (url: string) => OfflineItem | null
}

export function createOfflineQueue({
  account,
  backend,
  put,
  usage,
  qualityPref,
  itemFor,
  mineFor,
}: QueueContext) {
  /** Описание ролика и качества — для листа выбора. */
  async function prepare(source: OfflineSource): Promise<OfflinePrepareResult> {
    const parsed = parsePeerTubeUrl(source.peertubeUrl)
    if (!parsed) return { kind: 'unavailable' }
    let info: PeerTubeVideoInfo
    try {
      info = await getPeerTubeVideoInfo(parsed.host, parsed.videoId)
    } catch (e) {
      log.warn('no info', source.peertubeUrl, e)
      return { kind: 'unavailable' }
    }
    if (isProcessing(info)) return { kind: 'processing' }
    const b = await backend()
    const free = await b
      .usage()
      .then((u) => {
        usage.value = u
        return u.free
      })
      .catch(() => null)
    return { kind: 'ready', choice: { source, info, qualities: offlineQualities(info), free } }
  }

  /** Качество без вопроса: у аудио — самое маленькое, иначе — запомненное. */
  function autoQuality(choice: OfflineChoice): OfflineQuality | null {
    if (choice.source.kind === 'audio') return choice.qualities[0] ?? null
    const pref = qualityPref.value
    return pref === 'ask' ? null : pickQuality(choice.qualities, pref)
  }

  /** Поставить в очередь выбранное качество; `extra` — поля meta сверх обычных (`auto`). */
  async function start(
    choice: OfflineChoice,
    quality: OfflineQuality,
    extra: Pick<OfflineMeta, 'auto'> = {}
  ): Promise<OfflineItem> {
    const me = account.value
    if (!me) throw new Error('offline_needs_account')
    const b = await backend()
    if (me !== account.value) throw new Error('offline_needs_account')
    // Файл уже на устройстве (скачал другой аккаунт) — просто дописать себя.
    const existing = itemFor(choice.source.peertubeUrl)
    if (existing) return claim(existing)
    const parsed = parsePeerTubeUrl(choice.source.peertubeUrl)
    const captions = parsed
      ? await getPeerTubeCaptions(parsed.host, parsed.videoId).catch(() => [])
      : []
    if (me !== account.value) throw new Error('offline_needs_account')
    const { job, meta } = buildOfflineJob({
      source: choice.source,
      info: choice.info,
      quality,
      captions,
      account: me,
      withPlaylist: b.kind === 'android',
    })
    const item = await b.enqueue(job, { ...meta, ...extra })
    put(item, item.id)
    return item.meta.accounts?.includes(me) || me !== account.value ? item : claim(item)
  }

  /**
   * Пачка роликов: своё скачанное — мимо, скачанное другим аккаунтом — дописать
   * себя, остальное — описания с серверов, по BATCH_INFO_PARALLEL разом.
   */
  async function prepareMany(
    sources: readonly OfflineSource[],
    onProgress?: (done: number, total: number) => void
  ): Promise<OfflineBatch> {
    const me = account.value
    const b = await backend()
    if (me !== account.value) throw new Error('offline_needs_account')
    const seen = new Set<string>()
    const todo: OfflineSource[] = []
    let claimed = 0
    for (const source of sources) {
      if (me !== account.value) throw new Error('offline_needs_account')
      const key = offlineVideoKey(source.peertubeUrl)
      if (!key || seen.has(key)) continue
      seen.add(key)
      if (mineFor(source.peertubeUrl)) continue
      const existing = itemFor(source.peertubeUrl)
      if (existing) {
        await claim(existing).then(
          () => claimed++,
          (e: unknown) => log.warn('batch claim failed', existing.id, e)
        )
        continue
      }
      todo.push(source)
    }
    let done = 0
    onProgress?.(0, todo.length)
    const free = todo.length
      ? await b
          .usage()
          .then((u) => {
            usage.value = u
            return u.free
          })
          .catch(() => null)
      : null
    const prepared = await mapLimit(todo, BATCH_INFO_PARALLEL, async (source) => {
      const parsed = parsePeerTubeUrl(source.peertubeUrl)
      const info = parsed
        ? await getPeerTubeVideoInfo(parsed.host, parsed.videoId).catch(() => null)
        : null
      onProgress?.(++done, todo.length)
      if (!info || isProcessing(info)) return null
      const qualities = offlineQualities(info)
      return qualities.length ? { source, info, qualities, free } : null
    })
    const choices = prepared.filter((c): c is OfflineChoice => !!c)
    return {
      choices,
      rows: batchRows(choices.map((c) => c.qualities)),
      free,
      claimed,
      skipped: todo.length - choices.length,
    }
  }

  /** Качество ролика пачки: у аудио — самое маленькое, иначе — ближайшее не выше. */
  function batchQuality(choice: OfflineChoice, height: number): OfflineQuality | null {
    return choice.source.kind === 'audio'
      ? (choice.qualities[0] ?? null)
      : pickQuality(choice.qualities, height)
  }

  /** Сколько займёт пачка в этом качестве, байт. */
  function batchSize(batch: OfflineBatch, height: number): number {
    return batch.choices.reduce((sum, c) => sum + (batchQuality(c, height)?.size ?? 0), 0)
  }

  /** Поставить пачку в очередь по одному; сколько встало и сколько нет. */
  async function startMany(
    batch: OfflineBatch,
    height: number
  ): Promise<{ started: number; failed: number }> {
    const me = account.value
    let started = 0
    let failed = 0
    for (const choice of batch.choices) {
      if (me !== account.value) break
      const quality = batchQuality(choice, height)
      try {
        if (!quality) throw new Error('offline_no_quality')
        await start(choice, quality)
        started++
      } catch (e) {
        log.warn('batch start failed', choice.source.peertubeUrl, e)
        failed++
      }
    }
    return { started, failed }
  }

  async function claim(item: OfflineItem): Promise<OfflineItem> {
    const me = account.value
    if (!me || item.meta.accounts?.includes(me)) return item
    const b = await backend()
    if (me !== account.value) throw new Error('offline_needs_account')
    const updated = await b.patchMeta(item.id, { accounts: [...(item.meta.accounts ?? []), me] })
    put(updated, updated.id)
    return updated
  }

  return { prepare, autoQuality, start, prepareMany, batchQuality, batchSize, startMany, claim }
}

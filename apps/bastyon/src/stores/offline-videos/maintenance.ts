import { ref, watch, type Ref } from 'vue'
import type { OfflineBackend, OfflineItem } from '@/services/offline-video/types'
import { pickQuality } from '@/services/offline-video/offline-job'
import type { OfflineQualityPref } from '../offline-videos-store'
import type { createOfflineQueue } from './queue'
import { getPeerTubeVideoInfo } from '@/helpers/api/peertube-api'
import { PeerTubeFetchError, parsePeerTubeUrl } from '@/helpers/api/peertube-url'
import {
  AUTO_DEFAULT_HEIGHT,
  AUTO_FIRST_WINDOW_MS,
  AUTO_MAX_ITEMS,
  AUTO_MIN_FREE_BYTES,
  AUTO_PER_CHECK,
  autoCandidates,
  autoItems,
  expiredAuto,
} from '@/services/offline-video/offline-auto'
import { onAppForeground } from '@/helpers/common/app-foreground'
import { logger } from '@/services/logger'

const log = logger.scope('[offline-videos]')

const AUTO_KEY = 'offline:auto-subs'
/** До какого поста подписок уже смотрели (мс) — у каждого аккаунта своё. */
const autoSinceKey = (account: string): string => `offline:auto-since:${account}`
/** Первая проверка подписок — когда запуск прошёл, потом раз в час. */
const FIRST_AUTO_AFTER_MS = 90_000
const AUTO_EVERY_MS = 60 * 60 * 1000
/** Проверка «не удалил ли автор» — не чаще раза в сутки на ролик. */
const CHECK_EVERY_MS = 24 * 60 * 60 * 1000
/** Первая проверка — когда запуск уже прошёл. */
const FIRST_CHECK_AFTER_MS = 60_000

/** Сбои, которые проходят сами: сеть вернулась, Tor поднялся. */
const RETRY_ON_ONLINE = new Set(['network'])

function readAutoSubs(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) === '1'
  } catch {
    return false
  }
}

function readNumber(key: string): number | null {
  try {
    const n = Number(localStorage.getItem(key))
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

/** Безлимитная ли сеть: на Android знает служба, иначе — `navigator.connection`. */
async function unmeteredNetwork(backend: OfflineBackend): Promise<boolean> {
  if (backend.unmetered) return backend.unmetered().catch(() => false)
  const connection =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }).connection
      : undefined
  return !(connection?.saveData || connection?.type === 'cellular')
}

interface MaintenanceContext {
  account: Readonly<Ref<string | null>>
  hydrate: () => Promise<void>
  currentBackend: () => OfflineBackend | null
  items: ReadonlyMap<string, OfflineItem>
  itemFor: (url: string) => OfflineItem | null
  put: (item: OfflineItem, id: string) => void
  remove: (id: string) => Promise<void>
  qualityPref: Ref<OfflineQualityPref>
  persist: (key: string, value: string | null) => void
  queue: ReturnType<typeof createOfflineQueue>
}

/** Фоновые проверки, восстановление после сбоев сети и загрузки по подписке. */
export function createOfflineMaintenance({
  account,
  hydrate,
  currentBackend,
  items,
  itemFor,
  put,
  remove,
  qualityPref,
  persist,
  queue,
}: MaintenanceContext) {
  const { prepare, start } = queue
  /** Новые ролики подписок качаются сами. */
  const autoSubs = ref<boolean>(readAutoSubs())
  async function retryWhere(test: (item: OfflineItem) => boolean): Promise<void> {
    const backend = currentBackend()
    if (!backend) return
    for (const item of items.values()) {
      if (test(item)) await backend.resume(item.id).catch(() => {})
    }
  }

  function startTimers(): void {
    if (typeof window === 'undefined') return
    // Сеть вернулась — продолжить то, что упало из-за неё.
    window.addEventListener('online', () => {
      void retryWhere(
        (i) => i.state.status === 'failed' && RETRY_ON_ONLINE.has(String(i.state.error))
      )
      void checkDeletedAll()
    })
    setTimeout(() => void checkDeletedAll(), FIRST_CHECK_AFTER_MS)
    setInterval(() => void checkDeletedAll(), CHECK_EVERY_MS)
    // Новые ролики подписок: после запуска, раз в час, с вернувшейся сетью и
    // при возвращении в приложение.
    window.addEventListener('online', () => void runAuto())
    setTimeout(() => void runAuto(), FIRST_AUTO_AFTER_MS)
    setInterval(() => void runAuto(), AUTO_EVERY_MS)
    onAppForeground(() => void runAuto())
    // Tor поднялся — продолжить то, что его ждало.
    void import('@/stores/tor-store')
      .then(({ useTorStore }) => {
        const tor = useTorStore()
        watch(
          // Пауза от нативного загрузчика иногда приходит позже Ready.
          () => {
            if (!tor.shouldTorify && tor.routingMode !== 'direct') return []
            return [...items.values()]
              .filter(
                (item) => item.state.status === 'paused' && item.state.error === 'tor_not_ready'
              )
              .map((item) => item.id)
          },
          (waiting, previous) => {
            const backend = currentBackend()
            if (!backend) return
            for (const id of waiting) {
              if (!previous?.includes(id)) void backend.resume(id).catch(() => {})
            }
          },
          { immediate: true }
        )
      })
      .catch(() => {})
  }

  async function setAutoSubs(on: boolean): Promise<void> {
    autoSubs.value = on
    persist(AUTO_KEY, on ? '1' : null)
    if (on) await runAuto()
  }

  let autoRunning: Promise<void> | null = null

  /** Проверка подписок; идущая не запускается второй раз. */
  function runAuto(now: number = Date.now()): Promise<void> {
    autoRunning ??= autoCheck(now)
      .catch((e: unknown) => log.warn('auto check failed', e))
      .finally(() => {
        autoRunning = null
      })
    return autoRunning
  }

  /**
   * Убрать скачанное само, которому неделя (даже если загрузку подписок уже
   * выключили), и поставить свежие ролики подписок: на безлимитной сети, в
   * качестве по умолчанию (при «Спрашивать» — AUTO_DEFAULT_HEIGHT), не больше
   * AUTO_PER_CHECK за раз и AUTO_MAX_ITEMS всего, пока свободно больше
   * AUTO_MIN_FREE_BYTES. Ролик ещё в обработке — посмотрим в следующий раз.
   */
  async function autoCheck(now: number): Promise<void> {
    await hydrate()
    const b = currentBackend()
    const me = account.value
    if (!b || !me) return
    for (const item of expiredAuto(items.values(), me, now)) {
      if (me !== account.value) return
      await remove(item.id).catch((e: unknown) => log.warn('auto expire failed', item.id, e))
    }
    if (!autoSubs.value) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    const room = Math.min(AUTO_PER_CHECK, AUTO_MAX_ITEMS - autoItems(items.values(), me).length)
    if (room <= 0 || !(await unmeteredNetwork(b))) return

    const sinceKey = autoSinceKey(me)
    const since = readNumber(sinceKey) ?? now - AUTO_FIRST_WINDOW_MS
    const { fetchSubscriptionVideos } = await import('@/services/offline-video/subscription-videos')
    const videos = await fetchSubscriptionVideos(me)
    const picked = autoCandidates(videos, {
      since,
      have: (url) => !!itemFor(url),
      limit: room,
    })
    let next = Math.max(since, ...videos.map((v) => v.time))
    const pref = qualityPref.value
    for (const video of picked) {
      const result = await prepare(video.source)
      if (me !== account.value) return
      if (result.kind === 'processing') {
        next = Math.min(next, video.time - 1)
        continue
      }
      if (result.kind !== 'ready') continue
      const quality = pickQuality(
        result.choice.qualities,
        pref === 'ask' ? AUTO_DEFAULT_HEIGHT : pref
      )
      if (!quality) continue
      const free = result.choice.free
      if (free !== null && free < quality.size + AUTO_MIN_FREE_BYTES) break
      await start(result.choice, quality, { auto: now }).catch((e: unknown) =>
        log.warn('auto start failed', video.source.peertubeUrl, e)
      )
    }
    persist(sinceKey, String(next))
  }

  /**
   * Не удалил ли автор: ролика нет ни на одной ноде, в архиве и у прокси
   * (`not-found` описания). Файл остаётся, на карточке — пометка.
   */
  async function checkDeleted(item: OfflineItem, now: number = Date.now()): Promise<void> {
    const b = currentBackend()
    if (!b || item.meta.authorDeleted) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    const parsed = parsePeerTubeUrl(item.meta.peertubeUrl)
    if (!parsed) return
    let deleted = false
    try {
      await getPeerTubeVideoInfo(parsed.host, parsed.videoId)
    } catch (e) {
      // Сеть или нода молчит — не значит «удалён».
      if (!(e instanceof PeerTubeFetchError && e.code === 'not-found')) return
      deleted = true
    }
    const patch = deleted ? { authorDeleted: now, checkedAt: now } : { checkedAt: now }
    const updated = await b.patchMeta(item.id, patch).catch(() => null)
    if (updated && items.has(item.id)) put(updated, item.id)
  }

  async function checkDeletedAll(now: number = Date.now()): Promise<void> {
    for (const item of [...items.values()]) {
      if (item.state.status !== 'done' || item.meta.authorDeleted) continue
      if (now - (item.meta.checkedAt ?? 0) < CHECK_EVERY_MS) continue
      await checkDeleted(item, now)
    }
  }

  /** Открыли ролик с сетью — заодно проверить его. */
  function noteOpened(peertubeUrl: string): void {
    const item = itemFor(peertubeUrl)
    if (item && Date.now() - (item.meta.checkedAt ?? 0) >= CHECK_EVERY_MS) void checkDeleted(item)
  }

  return { startTimers, autoSubs, setAutoSubs, runAuto, checkDeleted, checkDeletedAll, noteOpened }
}

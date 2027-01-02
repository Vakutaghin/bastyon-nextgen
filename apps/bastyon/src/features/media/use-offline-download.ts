// «Скачать» откуда угодно: кнопка под роликом, меню карточки, меню плеера.
// Спрашивает описание ролика, выбирает качество (у аудио — самое маленькое,
// у видео — запомненное или лист выбора) и ставит в очередь. «Скачать всё» у
// коллекции и плейлиста — то же для пачки: качество одно на всех.

import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { appToast } from '@/services/toast/app-toast'
import { requireAuth } from '@/composables/use-auth-gate'
import { useAuthStore } from '@/blockchain/store/auth-store'
import {
  offlineSourceFromPost,
  offlineSourcesFromPost,
  type OfflinePostLike,
} from '@/services/offline-video/offline-source'
import type { OfflineQuality, OfflineSource } from '@/services/offline-video/offline-job'
import { formatBytes } from '@/services/offline-video/format-bytes'
import {
  useOfflineVideosStore,
  type OfflineBatch,
  type OfflineChoice,
} from '@/stores/offline-videos-store'

/** Сверх размера ролика должно оставаться свободным (как у бэкендов). */
export const OFFLINE_SPARE_BYTES = 200 * 1024 * 1024

export { offlineSourceFromPost, offlineSourcesFromPost, type OfflinePostLike }

export function useOfflineDownload() {
  const { t, locale } = useI18n()
  const store = useOfflineVideosStore()
  const auth = useAuthStore()
  const busy = ref(false)
  /** Готовится пачка: сколько описаний пришло из скольких; null — не готовится. */
  const batchProgress = ref<{ done: number; total: number } | null>(null)

  /** Хватит ли места; нет — сказать сколько нужно. */
  function fits(free: number | null, size: number): boolean {
    if (free === null || !size) return true
    if (free >= size + OFFLINE_SPARE_BYTES) return true
    appToast.error({
      message: t('offlineVideo.noSpace'),
      description: t('offlineVideo.noSpaceHint', {
        need: formatBytes(size + OFFLINE_SPARE_BYTES, locale.value),
        free: formatBytes(free, locale.value),
      }),
    })
    return false
  }

  async function begin(choice: OfflineChoice, quality: OfflineQuality): Promise<boolean> {
    if (!fits(choice.free, quality.size)) return false
    try {
      await store.start(choice, quality)
      appToast.success({ message: t('offlineVideo.started'), key: 'offline-started' })
      return true
    } catch {
      appToast.error({ message: t('offlineVideo.startFailed') })
      return false
    }
  }

  async function run(source: OfflineSource, height?: number): Promise<void> {
    const owner = auth.getUserAddress
    busy.value = true
    try {
      await store.hydrate()
      if (owner !== auth.getUserAddress) return
      if (!store.available) {
        appToast.info({ message: t('offlineVideo.notHere') })
        return
      }
      const existing = store.itemFor(source.peertubeUrl)
      if (existing) {
        if (height !== undefined && existing.meta.height !== height) {
          appToast.error({ message: t('offlineVideo.unavailableNow') })
          return
        }
        await store.claim(existing)
        if (owner === auth.getUserAddress)
          appToast.success({ message: t('offlineVideo.started'), key: 'offline-started' })
        return
      }
      const result = await store.prepare(source)
      if (owner !== auth.getUserAddress) return
      if (result.kind === 'processing') {
        appToast.info({ message: t('offlineVideo.processing') })
        return
      }
      if (result.kind === 'unavailable' || !result.choice.qualities.length) {
        appToast.error({ message: t('offlineVideo.unavailableNow') })
        return
      }
      // Явный выбор действует только на эту загрузку, без подмены другим разрешением.
      if (height !== undefined) {
        const selected = result.choice.qualities.find((q) => q.height === height)
        if (selected) await begin(result.choice, selected)
        else appToast.error({ message: t('offlineVideo.unavailableNow') })
        return
      }
      const auto = store.autoQuality(result.choice)
      if (auto) await begin(result.choice, auto)
      else store.openSheet(result.choice)
    } catch {
      if (owner === auth.getUserAddress) appToast.error({ message: t('offlineVideo.startFailed') })
    } finally {
      busy.value = false
    }
  }

  /** Скачать ролик поста. Без входа — сначала вход. */
  function download(source: OfflineSource | null, height?: number): void {
    if (!source || busy.value) return
    if (!auth.isUserAuthenticated) {
      requireAuth(() => void run(source, height))
      return
    }
    void run(source, height)
  }

  /** Что встало в очередь и что пропущено; `audio` — пачка из треков. */
  function reportMany(queued: number, skipped: number, audio: boolean): void {
    if (!queued) {
      appToast.error({ message: t('offlineVideo.batchUnavailable') })
      return
    }
    const key = audio ? 'offlineVideo.batchStartedAudio' : 'offlineVideo.batchStarted'
    appToast.success({
      message: t(key, { n: queued }, queued),
      description: skipped ? t('offlineVideo.batchSkipped', { n: skipped }, skipped) : undefined,
      key: 'offline-started',
    })
  }

  const isAudioBatch = (batch: OfflineBatch): boolean =>
    batch.choices.every((c) => c.source.kind === 'audio')

  /** Поставить пачку в выбранном качестве (у аудио — самое маленькое). */
  async function beginMany(batch: OfflineBatch, height: number): Promise<boolean> {
    if (!fits(batch.free, store.batchSize(batch, height))) return false
    const { started, failed } = await store.startMany(batch, height)
    reportMany(started + batch.claimed, batch.skipped + failed, isAudioBatch(batch))
    return started + batch.claimed > 0
  }

  async function runMany(resolve: () => Promise<readonly OfflinePostLike[]>): Promise<void> {
    const owner = auth.getUserAddress
    batchProgress.value = { done: 0, total: 0 }
    try {
      await store.hydrate()
      if (owner !== auth.getUserAddress) return
      if (!store.available) {
        appToast.info({ message: t('offlineVideo.notHere') })
        return
      }
      const sources = (await resolve()).flatMap(offlineSourcesFromPost)
      if (owner !== auth.getUserAddress) return
      const batch = await store.prepareMany(sources, (done, total) => {
        batchProgress.value = { done, total }
      })
      if (owner !== auth.getUserAddress) return
      if (!batch.choices.length) {
        const audio = sources.every((s) => s.kind === 'audio')
        if (batch.claimed || batch.skipped) reportMany(batch.claimed, batch.skipped, audio)
        else appToast.info({ message: t('offlineVideo.batchAllDone') })
        return
      }
      const pref = store.qualityPref
      if (isAudioBatch(batch)) await beginMany(batch, 0)
      else if (pref !== 'ask') await beginMany(batch, pref)
      else store.openBatchSheet(batch)
    } catch {
      if (owner === auth.getUserAddress) appToast.error({ message: t('offlineVideo.startFailed') })
    } finally {
      batchProgress.value = null
    }
  }

  /** Скачать все ролики списка; `resolve` отдаёт их все. Без входа — сначала вход. */
  function downloadAll(resolve: () => Promise<readonly OfflinePostLike[]>): void {
    if (batchProgress.value) return
    if (!auth.isUserAuthenticated) {
      requireAuth(() => void runMany(resolve))
      return
    }
    void runMany(resolve)
  }

  return { busy, download, begin, batchProgress, downloadAll, beginMany }
}

/**
 * Скачанные ролики для просмотра без сети, как в приложении YouTube.
 *
 * Список ведёт бэкенд платформы (services/offline-video): Rust на компьютере,
 * служба на Android, воркер в вебе. Стор читает его один раз и дальше живёт
 * событиями: `changed` — ролик целиком, `progress` — только байты. Ход загрузки
 * лежит в отдельной реактивной Map: карточка читает своё поле, список на
 * каждый байт не перерисовывается.
 *
 * Скачанное принадлежит аккаунтам: один файл на устройстве, в `meta.accounts`
 * все, кто его скачал. Страница «Скачанное» показывает свои; удалить у себя —
 * убрать свой адрес, последний адрес — удалить файл. Выход из всех аккаунтов
 * стирает всё.
 *
 * Ролик, который автор удалил, остаётся — с пометкой (решение пользователя).
 * Сроков и привязок, как у YouTube, нет.
 */

import { createOfflineQueue, type OfflineChoice, type OfflineBatch } from './offline-videos/queue'
import { createOfflineMaintenance } from './offline-videos/maintenance'
export type { OfflineChoice, OfflineBatch, OfflinePrepareResult } from './offline-videos/queue'
import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowReactive, shallowRef, watch } from 'vue'

import { appToast } from '@/services/toast/app-toast'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { t } from '@/i18n'
import { offlineBackend } from '@/services/offline-video/backend'
import {
  offlineVideoKey,
  rememberOfflineItem,
  rememberOfflineItems,
} from '@/services/offline-video/offline-lookup'
import type {
  OfflineBackend,
  OfflineChanged,
  OfflineItem,
  OfflineLocation,
  OfflineMoving,
  OfflineProgress,
  OfflineUsage,
} from '@/services/offline-video/types'
import { logger } from '@/services/logger'

const log = logger.scope('[offline-videos]')

/** Качество по умолчанию: «Спрашивать» или высота. */
export type OfflineQualityPref = 'ask' | number
export const OFFLINE_QUALITY_CHOICES: readonly OfflineQualityPref[] = [
  'ask',
  144,
  240,
  360,
  480,
  720,
  1080,
]

const QUALITY_KEY = 'offline:quality'
const WIFI_ONLY_KEY = 'offline:wifi-only'
/**
 * Веб: ролик качает другая вкладка, и остановить её загрузку отсюда нельзя —
 * воркер отвечает `busy` (web-worker.ts). Сказать, где это сделать: раньше
 * «Приостановить» и «Отменить загрузку» молча ничего не делали. true — это был
 * `busy` и пользователю сказано.
 */
function reportOtherTab(e: unknown): boolean {
  if (!(e instanceof Error) || e.message !== 'busy') return false
  appToast.info({
    message: t('offlineVideo.otherTab'),
    description: t('offlineVideo.otherTabHint'),
    key: 'offline-other-tab',
  })
  return true
}

function readQualityPref(): OfflineQualityPref {
  try {
    const raw = localStorage.getItem(QUALITY_KEY)
    const n = raw ? Number(raw) : NaN
    return Number.isFinite(n) && n > 0 ? n : 'ask'
  } catch {
    return 'ask'
  }
}

function readWifiOnly(): boolean {
  try {
    return localStorage.getItem(WIFI_ONLY_KEY) !== '0'
  } catch {
    return true
  }
}

function persist(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* настройка — по возможности */
  }
}

export const useOfflineVideosStore = defineStore('offline-videos', () => {
  const auth = useAuthStore()

  /** На этой платформе можно скачивать. */
  const available = ref(false)
  /** Список прочитан. */
  const ready = ref(false)
  const items = shallowReactive(new Map<string, OfflineItem>())
  /** Ход загрузки по id — читают карточки. */
  const progress = reactive(new Map<string, { received: number; total: number }>())
  const usage = ref<OfflineUsage | null>(null)
  const qualityPref = ref<OfflineQualityPref>(readQualityPref())
  const wifiOnly = ref<boolean>(readWifiOnly())
  /** Где лежит скачанное; null — ещё не спрашивали или выбрать нельзя. */
  const location = ref<OfflineLocation | null>(null)
  /** Идёт перенос: сколько роликов уже на новом месте. */
  const moving = ref<OfflineMoving | null>(null)
  /** На этой платформе можно выбрать, где хранить. */
  const canChooseLocation = ref(false)

  /** Лист выбора качества: что качать. */
  const sheet = shallowRef<OfflineChoice | null>(null)
  /** Тот же лист для пачки роликов. */
  const batchSheet = shallowRef<OfflineBatch | null>(null)
  /** Окно скачанного ролика. */
  const openedId = ref<string | null>(null)
  const opened = computed<OfflineItem | null>(() =>
    openedId.value ? (items.get(openedId.value) ?? null) : null
  )

  let backendRef: OfflineBackend | null = null
  let hydrating: Promise<void> | null = null

  const account = computed<string | null>(() => auth.getUserAddress ?? null)

  /** Скачанное текущим аккаунтом, свежее сверху. */
  const mine = computed<OfflineItem[]>(() => {
    const me = account.value
    if (!me) return []
    return [...items.values()]
      .filter((i) => i.meta.accounts?.includes(me))
      .sort((a, b) => (b.meta.createdAt ?? 0) - (a.meta.createdAt ?? 0))
  })

  /** Из общей шапки, ленты и библиотеки открываем непустую вкладку. */
  const downloadsPath = computed(() =>
    mine.value.length && mine.value.every((i) => i.meta.kind === 'audio')
      ? '/audio/downloads'
      : '/video/downloads'
  )

  const mineUsed = computed<number>(() =>
    mine.value.reduce(
      (sum, i) => sum + (i.state.status === 'done' ? i.state.total : i.state.received),
      0
    )
  )

  function put(item: OfflineItem | null, id: string): void {
    if (openedId.value === id && (!item || !canPlay(item))) closePlayer()
    if (item) items.set(id, item)
    else items.delete(id)
    if (!item || item.state.status === 'done') progress.delete(id)
    else progress.set(id, { received: item.state.received, total: item.state.total })
    rememberOfflineItem(id, item)
  }

  function onChanged(e: OfflineChanged): void {
    put(e.item, e.id)
  }

  function onProgress(p: OfflineProgress): void {
    const entry = progress.get(p.id)
    if (entry) {
      entry.received = p.received
      entry.total = p.total
    } else {
      progress.set(p.id, { received: p.received, total: p.total })
    }
  }

  /** Ролик по ссылке поста — у любого аккаунта (файл один на устройстве). */
  function itemFor(peertubeUrl: string | undefined | null): OfflineItem | null {
    const key = offlineVideoKey(peertubeUrl)
    if (!key) return null
    for (const item of items.values()) {
      if (offlineVideoKey(item.meta.peertubeUrl) === key || item.meta.uuid?.toLowerCase() === key) {
        return item
      }
    }
    return null
  }

  /** Ролик по ссылке — если его скачал текущий аккаунт. */
  function mineFor(peertubeUrl: string | undefined | null): OfflineItem | null {
    const item = itemFor(peertubeUrl)
    const me = account.value
    return item && me && item.meta.accounts?.includes(me) ? item : null
  }

  const queue = createOfflineQueue({ account, backend, put, usage, qualityPref, itemFor, mineFor })
  const { startTimers, autoSubs, setAutoSubs, runAuto, checkDeleted, checkDeletedAll, noteOpened } =
    createOfflineMaintenance({
      account,
      hydrate,
      currentBackend: () => backendRef,
      items,
      itemFor,
      put,
      remove,
      qualityPref,
      persist,
      queue,
    })

  /** Прочитать список и подписаться на события. Один раз. */
  function hydrate(): Promise<void> {
    hydrating ??= (async () => {
      const backend = await offlineBackend()
      if (!backend) {
        ready.value = true
        return
      }
      backendRef = backend
      available.value = true
      await backend.onChanged(onChanged)
      await backend.onProgress(onProgress)
      canChooseLocation.value = !!backend.location && !!backend.moveTo
      if (backend.onMoving)
        await backend.onMoving((p) => {
          if (moving.value) moving.value = p
        })
      const list = await backend.list().catch((e: unknown) => {
        log.warn('list failed', e)
        return [] as OfflineItem[]
      })
      items.clear()
      for (const item of list) put(item, item.id)
      rememberOfflineItems(list)
      if (backend.setWifiOnly) void backend.setWifiOnly(wifiOnly.value).catch(() => {})
      ready.value = true
      startTimers()
    })()
    return hydrating
  }

  async function backend(): Promise<OfflineBackend> {
    await hydrate()
    if (!backendRef) throw new Error('offline_unavailable')
    return backendRef
  }

  async function pause(id: string): Promise<void> {
    try {
      await (await backend()).pause(id)
    } catch (e) {
      if (!reportOtherTab(e)) throw e
    }
  }

  async function resume(id: string): Promise<void> {
    await (await backend()).resume(id)
  }

  /**
   * Удалить у себя: убрать свой адрес; файл стирается, когда адресов не
   * осталось. Без аккаунта (страница настроек гостя) — стирается сразу.
   */
  async function remove(id: string): Promise<void> {
    const me = account.value
    const b = await backend()
    if (me !== account.value) return
    const item = items.get(id)
    if (me && !item?.meta.accounts?.includes(me)) return
    const others = (item?.meta.accounts ?? []).filter((a) => a !== me)
    if (item && me && others.length) {
      put(await b.patchMeta(id, { accounts: others }), id)
      return
    }
    try {
      await b.remove(id)
    } catch (e) {
      if (reportOtherTab(e)) return
      throw e
    }
    put(null, id)
  }

  /** «Удалить всё» на странице «Скачанное» — своё. */
  async function removeMine(): Promise<void> {
    for (const item of [...mine.value]) await remove(item.id).catch(() => {})
  }

  /** Аккаунт удалён с устройства — его адрес уходит из скачанного. */
  async function forgetAccount(address: string): Promise<void> {
    await hydrate()
    const b = backendRef
    if (!b) return
    for (const item of [...items.values()]) {
      const accounts = item.meta.accounts ?? []
      if (!accounts.includes(address)) continue
      const rest = accounts.filter((a) => a !== address)
      try {
        if (rest.length) put(await b.patchMeta(item.id, { accounts: rest }), item.id)
        else {
          await b.remove(item.id)
          put(null, item.id)
        }
      } catch (e) {
        log.warn('forget failed', item.id, e)
      }
    }
  }

  /** Стереть всё скачанное на устройстве. */
  async function clearAll(): Promise<void> {
    await hydrate()
    const b = backendRef
    if (!b) return
    try {
      await b.clear()
    } catch (e) {
      // Остальное стёрто (по каждому пришло `changed`), остался ролик, который
      // качает другая вкладка.
      if (!reportOtherTab(e)) throw e
      usage.value = null
      return
    }
    for (const id of [...items.keys()]) put(null, id)
    usage.value = null
  }

  async function refreshUsage(): Promise<void> {
    const b = backendRef ?? (await hydrate(), backendRef)
    if (!b) return
    usage.value = await b.usage().catch(() => usage.value)
  }

  async function refreshLocation(): Promise<void> {
    const b = backendRef ?? (await hydrate(), backendRef)
    if (!b?.location) return
    location.value = await b.location().catch(() => location.value)
  }

  /**
   * Перенести скачанное (компьютер — папка или null, Android — 'internal' или
   * 'sd'). Загрузки встают и продолжаются на новом месте. Ошибка — код бэкенда
   * в `Error.message`.
   */
  async function moveTo(target: string | null): Promise<void> {
    const b = await backend()
    if (!b.moveTo || moving.value) return
    moving.value = { done: 0, total: 0 }
    try {
      location.value = await b.moveTo(target)
    } catch (e) {
      throw new Error(typeof e === 'string' ? e : e instanceof Error ? e.message : 'io', {
        cause: e,
      })
    } finally {
      moving.value = null
      // Список и место — заново: папки те же, но лежат теперь в другом месте.
      const list = await b.list().catch(() => null)
      if (list) {
        for (const id of [...items.keys()]) if (!list.some((i) => i.id === id)) put(null, id)
        for (const item of list) put(item, item.id)
      }
      await refreshUsage()
    }
  }

  /** Скачанное само — оставить насовсем: неделя больше не считается. */
  async function keep(id: string): Promise<void> {
    put(await (await backend()).patchMeta(id, { auto: null }), id)
  }

  function setQualityPref(pref: OfflineQualityPref): void {
    qualityPref.value = pref
    persist(QUALITY_KEY, pref === 'ask' ? null : String(pref))
  }

  async function setWifiOnly(on: boolean): Promise<void> {
    wifiOnly.value = on
    persist(WIFI_ONLY_KEY, on ? null : '0')
    await backendRef?.setWifiOnly?.(on)
  }

  function openSheet(choice: OfflineChoice): void {
    sheet.value = choice
  }

  function closeSheet(): void {
    sheet.value = null
  }

  function openBatchSheet(batch: OfflineBatch): void {
    batchSheet.value = batch
  }

  function closeBatchSheet(): void {
    batchSheet.value = null
  }

  function canPlay(item: OfflineItem): boolean {
    return (
      item.state.status === 'done' &&
      !!account.value &&
      !!item.meta.accounts?.includes(account.value)
    )
  }

  watch(
    account,
    () => {
      closePlayer()
      closeSheet()
      closeBatchSheet()
    },
    { flush: 'sync' }
  )

  function openPlayer(id: string): void {
    const item = items.get(id)
    if (item && canPlay(item)) openedId.value = id
  }

  function closePlayer(): void {
    openedId.value = null
  }

  return {
    available,
    sheet,
    batchSheet,
    opened,
    openSheet,
    closeSheet,
    openBatchSheet,
    closeBatchSheet,
    openPlayer,
    closePlayer,
    ready,
    items,
    progress,
    usage,
    qualityPref,
    wifiOnly,
    autoSubs,
    location,
    moving,
    canChooseLocation,
    refreshLocation,
    moveTo,
    mine,
    mineUsed,
    downloadsPath,
    hydrate,
    itemFor,
    mineFor,
    ...queue,
    pause,
    resume,
    remove,
    removeMine,
    forgetAccount,
    clearAll,
    refreshUsage,
    setQualityPref,
    setWifiOnly,
    setAutoSubs,
    keep,
    runAuto,
    checkDeleted,
    checkDeletedAll,
    noteOpened,
  }
})

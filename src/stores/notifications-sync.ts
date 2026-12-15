import { notificationsAPI } from '@/db/apis/notifications-api'
import type {
  GetMissedInfoBlockItem,
  GetMissedInfoEventItem,
} from '@/types/rpc-responses/get-missed-info'
import {
  canonicalStoredMesType,
  mapMissedEventToNotification,
  notificationTypeFor,
  preferEventsOverTransfers,
} from './notifications-mappers'
import {
  loadLastBlockFromSettings,
  saveLastBlockToSettings,
  loadFetchBlockFromSettings,
  saveFetchBlockToSettings,
  loadHiddenIdsFromSettings,
  saveHiddenIdsToSettings,
} from './notifications-settings'
import { MES_TYPE_TITLE_KEYS, NOTIFICATIONS_KEEP_LIMIT } from './notifications-constants'
import { fetchCurrentBlockHeight, isTimeoutError, fetchMissedInfo } from './notifications-fetch'

import type { StoredNotification } from '@/db/types'
import type { NotificationItem } from './notifications-types'

interface NotificationSync {
  items: NotificationItem[]
  lastBlock: number
  readBlock: number
  hiddenIds: Set<string>
  cacheSnapshots(items: NotificationItem[]): void
  onNewNotifications: ((items: NotificationItem[]) => void) | null
}

type RecordData = Omit<StoredNotification, 'address'>

// Не пишем в базу вложенные снимки событий или реактивные прокси.
function recordOf(item: NotificationItem | StoredNotification): RecordData {
  const {
    id,
    nblock = 0,
    type,
    title,
    description,
    time,
    link,
    from,
    shareId,
    commentId,
    parentId,
    mesType,
    upvoteVal,
    donation,
  } = item
  return {
    id,
    nblock,
    type,
    title,
    description,
    time,
    link,
    from,
    shareId,
    commentId,
    ...(parentId !== undefined ? { parentId } : {}),
    mesType,
    upvoteVal,
    ...(donation ? { donation } : {}),
  }
}

// В старых записях могут быть имена ноды (post, cScore, contentBoost).
function restore(record: StoredNotification): NotificationItem {
  const mesType = canonicalStoredMesType(record.mesType)
  const renamed = mesType !== record.mesType
  return {
    ...recordOf(record),
    mesType,
    seen: false,
    type: renamed ? notificationTypeFor(mesType) : (record.type as NotificationItem['type']),
    title: renamed ? ((mesType && MES_TYPE_TITLE_KEYS[mesType]) ?? record.title) : record.title,
  }
}

async function pruneStored(store: NotificationSync, address: string, stale: () => boolean) {
  try {
    const stored = await notificationsAPI.getAllByAddress(address)
    if (stale() || !stored.length) return
    const extra = stored.slice(NOTIFICATIONS_KEEP_LIMIT).map((s) => s.id)
    if (extra.length) await notificationsAPI.deleteMany(address, extra)
    if (stale()) return
    const dropped = new Set(extra)
    if (extra.length) store.items = store.items.filter((item) => !dropped.has(item.id))
    const kept = new Set(stored.slice(0, NOTIFICATIONS_KEEP_LIMIT).map((n) => n.id))
    const hidden = [...store.hiddenIds].filter((id) => kept.has(id))
    if (hidden.length !== store.hiddenIds.size) {
      store.hiddenIds = new Set(hidden)
      await saveHiddenIdsToSettings(address, store.hiddenIds)
    }
  } catch (error) {
    console.warn('[notifications] prune failed', error)
  }
}

export async function syncNotifications(
  store: NotificationSync,
  address: string,
  stale: () => boolean,
  refresh = false
) {
  // Скрытие или прочтение во время запроса к базе важнее старой копии.
  const previousHidden = store.hiddenIds
  const [savedRead, savedFetch, stored, hidden] = await Promise.all([
    loadLastBlockFromSettings(address),
    loadFetchBlockFromSettings(address),
    notificationsAPI.getAllByAddress(address),
    loadHiddenIdsFromSettings(address),
  ])
  if (stale()) return
  if (store.hiddenIds === previousHidden) store.hiddenIds = hidden
  const memory = new Map(store.items.map((item) => [item.id, item]))
  store.items = stored.map((record) => memory.get(record.id) ?? restore(record))
  const start =
    store.lastBlock || savedFetch || savedRead || (await fetchCurrentBlockHeight().catch(() => 0))
  if (stale()) return
  store.lastBlock = start
  // Без начального указателя каждый опрос до первого открытия списка
  // принимал новый курсор загрузки за последнее прочтение.
  store.readBlock = Math.max(store.readBlock, savedRead ?? (store.readBlock || start))
  if (savedRead == null && store.readBlock > 0)
    void saveLastBlockToSettings(address, store.readBlock)
  for (let attempt = 0; ; attempt++) {
    try {
      const arr = await fetchMissedInfo(address, start)
      if (stale()) return
      const info = arr[0]
      const next =
        info && typeof info === 'object' && 'block' in info && 'contentsLang' in info
          ? Number((info as GetMissedInfoBlockItem).block) || start
          : start
      const events = arr.slice(1) as (GetMissedInfoEventItem | Record<string, unknown>)[]
      const known = new Set(store.items.map((n) => n.id))
      const fresh = preferEventsOverTransfers(
        events
          .map((n) => mapMissedEventToNotification(n, address))
          .filter((n): n is NotificationItem => n != null)
      ).filter((n) => {
        if (known.has(n.id)) return false
        known.add(n.id)
        return true
      })
      if (fresh.length) {
        await notificationsAPI.putMany(address, fresh.map(recordOf))
        if (stale()) return
        store.cacheSnapshots(fresh)
        store.items = [...fresh, ...store.items]
      }
      // Передвигаем курсор только после записи событий.
      store.lastBlock = next
      if (next > 0) void saveFetchBlockToSettings(address, next)
      if (fresh.length) {
        void pruneStored(store, address, stale)
        if (refresh) {
          try {
            store.onNewNotifications?.(fresh)
          } catch (error) {
            console.error('[notifications] onNewNotifications callback failed', error)
          }
        }
      }
      return
    } catch (error) {
      if (stale()) return
      if (attempt >= 2 || !isTimeoutError(error)) throw error
      await new Promise((resolve) => setTimeout(resolve, 2000))
      if (stale()) return
    }
  }
}

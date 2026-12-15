import { matrixService } from '../../services/matrix-service'
import { getRoomTimelineEvents } from '../../helpers'
import { mergeWithArchive } from '../../lib/archive-merge'
import { within } from '../../lib/within'
import { reachedHistoryStart, type HistoryRoom, type ChatHistory } from '../../lib/chat-history'
import type { Message } from '../../types'
import {
  ENCRYPTED_MESSAGE_PLACEHOLDER,
  HISTORY_SCAN_PAGE,
  HISTORY_STEP_TIMEOUT,
  KNOWN_DECRYPT_TIMEOUT,
} from '../consts'
import type { ChatContext, MxEvent, MxRoom } from './types'
import type { ChatCrypto } from './use-chat-crypto'
import type { MessageMapping } from './use-message-mapping'
import type { LoadMoreOptions } from './use-message-loading'

/** id события: у MatrixEvent — getId(), у сырого — event_id. */
export function eventIdOf(e: unknown): string | undefined {
  const ev = e as { getId?: () => string | undefined; event_id?: string } | null | undefined
  return typeof ev?.getId === 'function' ? ev.getId() : ev?.event_id
}

/** Переход к найденному: столько подгрузок ленты, не больше. */
const MAX_REVEAL_STEPS = 200

/**
 * События ленты комнаты без local-echo matrix-js-sdk (id вида `~…`): они
 * попадают в IndexedDB-стор и возвращаются при следующем запуске, сообщение
 * висит навсегда без ответа/удаления — действия требуют `$`-id. Своё только
 * что отправленное показывает наш оптимистичный слой, терять нечего (N19).
 */
export const timelineOf = (room: MxRoom): MxEvent[] =>
  getRoomTimelineEvents(room).filter((e) => {
    const id = typeof e?.getId === 'function' ? e.getId() : e?.event_id
    return typeof id !== 'string' || !id.startsWith('~')
  })

export function useHistoryQueries(
  ctx: ChatContext,
  chatCrypto: ChatCrypto,
  mapping: MessageMapping,
  history: Record<string, ChatHistory>,
  mapForOpen: (event: MxEvent) => Promise<Message | null>,
  loadMoreMessages: (id: string, opts: LoadMoreOptions) => Promise<void>
) {
  const { archive, messages, uiStore } = ctx
  const { ensurePcryptoInitialized, pcryptoService, waitForPcrypto } = chatCrypto
  const { mapEventToMessage } = mapping
  /**
   * Поиск по чату листает историю глубже ленты, не трогая её: события копятся
   * в ленте комнаты matrix-js-sdk, сообщения отдаются поиску. Ленту чата с
   * ними пересоберёт следующая подгрузка или переход к найденному
   * (mappedFrom). `slow` — страница не пришла за HISTORY_STEP_TIMEOUT.
   */
  const scanHistory = async (
    chatId: string,
    limit = HISTORY_SCAN_PAGE
  ): Promise<{ messages: Message[]; exhausted: boolean; slow?: boolean }> => {
    const client = matrixService.getClient()
    const room = matrixService.getRoom(chatId)
    if (!client || !room || typeof room.getLiveTimeline !== 'function') {
      return { messages: [], exhausted: true }
    }
    const historyRoom = room as unknown as HistoryRoom
    if (reachedHistoryStart(historyRoom)) return { messages: [], exhausted: true }
    const timeline = room.getLiveTimeline()
    const before = timeline.getEvents().length
    const more = await within(
      client.paginateEventTimeline(timeline, { backwards: true, limit }),
      HISTORY_STEP_TIMEOUT
    )
    if (!more.done) return { messages: [], exhausted: false, slow: true }
    const events = timeline.getEvents()
    // Листают назад — новое в начале ленты комнаты; local-echo (`~`) не берём.
    const fresh = events.slice(0, Math.max(0, events.length - before)).filter((e: MxEvent) => {
      const id = eventIdOf(e)
      return typeof id !== 'string' || !id.startsWith('~')
    })
    const mapped = await Promise.all(fresh.map((e: MxEvent) => mapForOpen(e)))
    return {
      messages: mapped.filter((m): m is Message => Boolean(m)),
      exhausted: !more.value || reachedHistoryStart(historyRoom),
    }
  }

  async function exportHistory(
    chatId: string,
    since: number,
    until: number,
    check: () => void
  ): Promise<Message[]> {
    const client = matrixService.getClient()
    const room = matrixService.getRoom(chatId)
    if (!client || !room || room.getMyMembership?.() !== 'join') throw new Error('Room unavailable')
    ensurePcryptoInitialized()
    if (!pcryptoService.value && uiStore.isInitInProgress) await waitForPcrypto()
    const timeline = room.getLiveTimeline()
    while (!reachedHistoryStart(room)) {
      check()
      const oldest = timeline.getEvents()[0]?.getTs?.()
      if (oldest != null && oldest < since) break
      const token = timeline.getPaginationToken('b')
      const result = await within(
        client.paginateEventTimeline(timeline, { backwards: true, limit: HISTORY_SCAN_PAGE }),
        HISTORY_STEP_TIMEOUT
      )
      if (!result.done) throw new Error('History request timed out')
      if (!result.value) break
      if (token === timeline.getPaginationToken('b')) throw new Error('History pagination stalled')
    }
    const server: Message[] = []
    for (const event of [...timeline.getEvents()]) {
      check()
      const ts = event.getTs()
      if (ts < since || ts >= until || eventIdOf(event)?.startsWith('~')) continue
      const message = await mapForOpen(event)
      if (message) server.push(message)
    }
    return mergeWithArchive(server, await archive.readChat(chatId), 0)
  }

  /**
   * Сообщения, которые уже есть на устройстве в ленте комнаты (синк, прошлые
   * подгрузки), — для поиска по всем чатам; ленту чата не трогает. Что не
   * расшифровалось за KNOWN_DECRYPT_TIMEOUT, в выдачу не идёт: расшифровка
   * доходит в фоне, следующий поиск его найдёт. Разобранное помнится, пока
   * лента комнаты та же и в ней нет заглушек.
   */
  let recentCache = new Map<string, { key: string; list: Message[] }>()
  const recentMessages = async (chatId: string): Promise<Message[]> => {
    const room = matrixService.getRoom(chatId)
    if (!room || typeof room.getLiveTimeline !== 'function') return []
    if (room.getMyMembership?.() === 'invite') return []
    const events = timelineOf(room)
    const key = `${events.length}:${eventIdOf(events[0])}:${eventIdOf(events[events.length - 1])}`
    const cache = recentCache
    const cached = cache.get(chatId)
    if (cached?.key === key) return cached.list
    let late = false
    const mapped = await Promise.all(
      events.map(async (e) => {
        const r = await within(mapEventToMessage(e), KNOWN_DECRYPT_TIMEOUT)
        if (!r.done) late = true
        return r.done ? r.value : null
      })
    )
    const list = mapped.filter((m): m is Message => Boolean(m))
    if (cache !== recentCache) return []
    if (!late && !list.some((m) => m.text === ENCRYPTED_MESSAGE_PLACEHOLDER)) {
      recentCache.set(chatId, { key, list })
    }
    return list
  }
  /** Выход из аккаунта: расшифрованное из лент комнат забываем. */
  const forgetRecent = () => {
    recentCache = new Map()
  }

  /** Время самого раннего сообщения в ленте чата; ленты нет — бесконечность. */
  const oldestLoaded = (chatId: string): number => messages[chatId]?.[0]?.timestamp ?? Infinity

  /**
   * Догружать ленту чата, пока не `reached`: историю сервера — страницами
   * HISTORY_SCAN_PAGE, копию на устройстве — до `until`. Листать некуда или
   * `stop` — хватит.
   */
  const revealUntil = async (
    chatId: string,
    reached: () => boolean,
    until: number | undefined,
    stop?: () => boolean
  ): Promise<void> => {
    const cache = recentCache
    for (let step = 0; step < MAX_REVEAL_STEPS && !reached(); step++) {
      if (cache !== recentCache || stop?.()) return
      const room = matrixService.getRoom(chatId)
      if (!room) return
      const before = messages[chatId]?.length ?? 0
      const events = room.getLiveTimeline().getEvents().length
      await loadMoreMessages(chatId, { limit: HISTORY_SCAN_PAGE, until })
      const grown = (messages[chatId]?.length ?? 0) > before
      const paged = room.getLiveTimeline().getEvents().length > events
      if (!grown && !paged && !history[chatId]?.archiveMore) return
    }
  }

  /**
   * Догрузить ленту чата до сообщения: найденного поиском глубже неё или
   * того, на которое отвечают. Время известно — лента, ушедшая раньше него,
   * дальше не листается: его там нет (удалено, не разобралось). false — не
   * дошли (листать некуда или `stop`).
   */
  const revealMessage = async (
    chatId: string,
    target: { id: string; timestamp?: number },
    stop?: () => boolean
  ): Promise<boolean> => {
    const has = () => !!messages[chatId]?.some((m) => m.id === target.id)
    const passed = () => target.timestamp !== undefined && oldestLoaded(chatId) < target.timestamp
    await revealUntil(chatId, () => has() || passed(), target.timestamp, stop)
    return has()
  }

  /**
   * Переход к дате: догрузить ленту, пока в ней не появится то, что было до
   * `at`. false — переписка начинается позже (или `stop`).
   */
  const revealDate = async (chatId: string, at: number, stop?: () => boolean): Promise<boolean> => {
    const reached = () => oldestLoaded(chatId) < at
    await revealUntil(chatId, reached, at, stop)
    return reached()
  }

  /**
   * Когда отправлено сообщение — чтобы догрузить ленту до него (переход по
   * цитате ответа): из ленты комнаты, из копии на устройстве, у сервера.
   * null — не узнали: стёрто, нет связи.
   */
  const messageTime = async (chatId: string, id: string): Promise<number | null> => {
    const room = matrixService.getRoom(chatId)
    const known = room?.findEventById?.(id)?.getTs?.()
    if (typeof known === 'number' && known > 0) return known
    if (archive.hasCopy(chatId)) {
      const saved = (await archive.readChat(chatId)).find((m) => m.id === id)
      if (saved) return saved.timestamp
    }
    const client = matrixService.getClient()
    if (!client?.fetchRoomEvent) return null
    try {
      const got = await within(client.fetchRoomEvent(chatId, id), HISTORY_STEP_TIMEOUT)
      const at = got.done ? (got.value as { origin_server_ts?: unknown })?.origin_server_ts : null
      return typeof at === 'number' ? at : null
    } catch {
      return null
    }
  }

  return {
    scanHistory,
    exportHistory,
    revealMessage,
    revealDate,
    messageTime,
    recentMessages,
    forgetRecent,
  }
}

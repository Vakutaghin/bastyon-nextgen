/**
 * Поиск по переписке, как в Telegram: лента остаётся на месте, найденные
 * сообщения перебираются стрелками — от новых к старым. Первое найденное
 * (самое свежее) открывается сразу; Enter — следующее, старше, Shift+Enter —
 * обратно. Слова подсвечиваются в ленте (message-list/use-search-highlight).
 *
 * Найденное — из загруженной ленты и из `extra`: того, что поиск нашёл в
 * истории глубже неё (use-history-search). Переход к такому сообщению
 * сначала догружает ленту до него (`load`).
 *
 * Из поиска по всем чатам чат открывается сразу на выбранном сообщении
 * (`openAt`), с тем же запросом.
 *
 * В группе можно искать сообщения одного участника (`sender`): со словами —
 * его сообщения с ними, без слов — все его сообщения.
 */

import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import type { Message } from '@/features/messenger/types'
import { messageMatches, searchTokens } from '@/features/messenger/lib/message-search'

/** Пауза в наборе, после которой ищем. */
export const SEARCH_DEBOUNCE_MS = 200

export interface RoomSearchOptions {
  /** Загруженная лента чата, от старых к новым. */
  messages: () => readonly Message[]
  /** Найденное глубже загруженной ленты (любой порядок). */
  extra?: () => readonly Message[]
  /** Прокрутить ленту к сообщению; false — его в ленте нет. */
  reveal: (id: string) => Promise<boolean>
  /** Догрузить ленту до сообщения; false — не вышло. */
  load?: (message: Message) => Promise<boolean>
  /** Сообщение от этого участника; по умолчанию — совпадение id. */
  fromSender?: (message: Message, sender: string) => boolean
}

export function useRoomSearch(opts: RoomSearchOptions) {
  const query = ref('')
  const tokens = ref<string[]>([])
  /** Искать только сообщения этого участника (Matrix id). */
  const sender = ref<string | null>(null)
  const index = ref(0)
  const fromSender = opts.fromSender ?? ((m: Message, who: string) => m.senderId === who)
  /** Идёт переход к сообщению, которого ещё нет в ленте. */
  const opening = ref(false)
  const missing = ref(false)

  let timer: ReturnType<typeof setTimeout> | null = null
  function flush(): void {
    if (timer) clearTimeout(timer)
    timer = null
    const next = searchTokens(query.value)
    if (next.join(' ') !== tokens.value.join(' ')) tokens.value = next
  }
  watch(query, () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(flush, SEARCH_DEBOUNCE_MS)
  })
  onScopeDispose(() => {
    if (timer) clearTimeout(timer)
    goSeq++
  })

  const active = computed(() => tokens.value.length > 0 || sender.value !== null)

  /** Подходит ли сообщение: все слова запроса и, если выбран, — от участника. */
  function matches(m: Message, words: readonly string[], who: string | null): boolean {
    if (who === null) return messageMatches(m, words)
    if (m.deleted || !fromSender(m, who)) return false
    return !words.length || messageMatches(m, words)
  }

  /**
   * Сообщение, выбранное в поиске по всем чатам (openAt): в найденном с
   * самого начала, даже если его ещё нет ни в ленте, ни в прочитанной истории.
   */
  const pinned = shallowRef<Message | null>(null)
  /** На каком сообщении встать при следующем новом запросе вместо самого свежего. */
  let startAt: string | null = null

  /** Найденное, от новых к старым, без повторов: из ленты — её экземпляр. */
  const hits = computed<Message[]>(() => {
    if (!active.value) return []
    const words = tokens.value
    const who = sender.value
    const seen = new Set<string>()
    const out: Message[] = []
    const sources = [...opts.messages(), ...(opts.extra?.() ?? [])]
    if (pinned.value) sources.push(pinned.value)
    for (const m of sources) {
      if (seen.has(m.id)) continue
      seen.add(m.id)
      if (!matches(m, words, who)) continue
      out.push(m)
    }
    return out.sort((a, b) => b.timestamp - a.timestamp)
  })

  const current = computed<Message | null>(() => hits.value[index.value] ?? null)
  const currentId = computed<string | null>(() => current.value?.id ?? null)

  let goSeq = 0
  async function go(): Promise<void> {
    const mine = ++goSeq
    opening.value = false
    missing.value = false
    const target = current.value
    if (!target) return
    const valid = () => mine === goSeq && currentId.value === target.id
    // Даже когда виртуальный список еще не отрисовал строку, сообщение уже в ленте.
    const inFeed = () => opts.messages().some((m) => m.id === target.id && !m.deleted)
    try {
      if ((await opts.reveal(target.id)) || !valid() || inFeed()) return
      opening.value = true
      const loaded = await opts.load?.(target)
      if (!valid()) return
      const visible = loaded && (await opts.reveal(target.id))
      if (valid()) missing.value = !visible && !inFeed()
    } catch {
      if (valid()) missing.value = !inFeed()
    } finally {
      if (mine === goSeq) opening.value = false
    }
  }

  // Новый запрос (слова или участник) — с самого свежего найденного. Тот же
  // запрос, а нашлось ещё (подгрузили историю, пришло новое) — стоим на том же.
  watch([tokens, sender, hits], ([words, who, list], [wordsBefore, whoBefore, before]) => {
    if (words !== wordsBefore || who !== whoBefore) {
      const at = startAt ? list.findIndex((m) => m.id === startAt) : -1
      startAt = null
      index.value = Math.max(0, at)
      void go()
      return
    }
    const id = before?.[index.value]?.id
    const at = id ? list.findIndex((m) => m.id === id) : -1
    if (at >= 0) index.value = at
    else if (index.value >= list.length) index.value = Math.max(0, list.length - 1)
    // Ничего не было, а теперь есть — к первому найденному.
    if (!before?.length && list.length) void go()
  })

  function older(): void {
    flush()
    if (index.value >= hits.value.length - 1) return
    index.value += 1
    void go()
  }

  function newer(): void {
    flush()
    if (index.value <= 0) return
    index.value -= 1
    void go()
  }

  function clear(): void {
    query.value = ''
    sender.value = null
    pinned.value = null
    startAt = null
    flush()
  }

  /** Искать сообщения участника (null — всех). Набранные слова остаются. */
  function setSender(id: string | null): void {
    flush()
    sender.value = id
  }

  /**
   * Открыть поиск сразу на сообщении: выбрали в поиске по всем чатам. Запрос
   * тот же, стрелки дальше перебирают найденное в этом чате.
   */
  function openAt(text: string, message: Message): void {
    if (timer) clearTimeout(timer)
    timer = null
    pinned.value = message
    startAt = message.id
    query.value = text
    // Новый массив, даже если слова те же: встать нужно на это сообщение.
    tokens.value = searchTokens(text)
  }

  return {
    query,
    tokens,
    sender,
    active,
    hits,
    index,
    current,
    currentId,
    opening,
    missing,
    older,
    newer,
    clear,
    setSender,
    openAt,
  }
}

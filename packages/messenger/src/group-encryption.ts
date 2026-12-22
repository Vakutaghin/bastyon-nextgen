/**
 * Помощники для групповой шифровки/расшифровки в Matrix-комнатах bastyon-chat:
 *
 * - {@link computeGroupUsershash} — md5 от dbId-отсортированных id участников + suffix.
 *   Совместимо с usershashVersion=13, version=2 из bastyon-chat. Это «ID комплекта
 *   ключей», по которому ищем state-event общего секрета.
 *
 * - {@link findCommonKeyStateEvent} — ищет state-событие `m.room.encryption` с
 *   `state_key = pcrypto.<sender>.<hash>` в currentState комнаты.
 *
 * - {@link decryptGroupCommonKey} — расшифровывает state-событие через pcrypto,
 *   возвращает строку-секрет (которой далее AES-CBC дешифруется тело сообщения).
 *
 * - {@link isGroupEncryptedContent} — heuristic-признак group-encrypted m.room.message:
 *   есть content.hash и body выглядит как hex-AES-CBC ciphertext (длина кратна 32).
 *
 * - {@link collectPcryptoUsers} — собирает PcryptoUser[] по memberIds, подтягивая
 *   профили из profileCache (с lazy fetch) и пробрасывая локальные ключи для «me».
 */

import CryptoJS from 'crypto-js'
import type { PcryptoService, User as PcryptoUser } from './pcrypto'
import type { DecryptableEvent } from './pcrypto'
import { getMatrixId } from './direct'
import { encryptTextWithSecret } from './group-text'
/**
 * Структурные (duck-typed) представления matrix-объектов, которые приходят из
 * сторов мессенджера. Намеренно НЕ импортируем SDK `Room`/`MatrixEvent` —
 * вызывающий код оперирует собственными узкими типами (`MxRoom`/`MxEvent`),
 * и строгие SDK-типы их бы отвергли. Описываем лишь читаемые поля.
 */
interface StateEventLike {
  getId?: () => string | undefined
  getStateKey?: () => string | undefined
  getSender?: () => string | null | undefined
  getContent?: () => Record<string, unknown>
  event?: Record<string, unknown>
}

interface RoomStateLike {
  // Единая широкая сигнатура: SDK-перегрузки getStateEvents(type) / (type, key)
  // и узкие `MxRoomState` сторов сводятся к этому контракту.
  getStateEvents?: (
    type: string,
    stateKey?: string
  ) => StateEventLike | StateEventLike[] | null | undefined
}

interface RoomLike {
  currentState?: RoomStateLike
}

/**
 * Совместимо с bastyon-chat: usershashVersion=13, version=2.
 * Сортировка по dbId asc; matrixId (вторичный ключ) — для детерминизма при равных dbId.
 * Из участников исключается локальный (myMatrixIdLocal), хэш — md5 от конкатенации
 * localPart matrix-id + суффикс _v13_2.
 */
export function computeGroupUsershash(users: PcryptoUser[], myMatrixIdLocal: string): string {
  const sorted = [...users].sort((a, b) => {
    const da = a.dbId || 0
    const db = b.dbId || 0
    if (da !== db) return da - db
    return a.id.localeCompare(b.id)
  })
  const otherIds = sorted.map((u) => getMatrixId(u.id)).filter((id) => id && id !== myMatrixIdLocal)
  return CryptoJS.MD5(otherIds.join('') + '_v13_2').toString()
}

export function findCommonKeyStateEvent(
  room: RoomLike | null | undefined,
  senderMatrixIdLocal: string,
  hash: string
): StateEventLike | null {
  if (!room?.currentState?.getStateEvents) return null
  const stateKey = `pcrypto.${senderMatrixIdLocal}.${hash}`
  const single = room.currentState.getStateEvents('m.room.encryption', stateKey)
  if (single && !Array.isArray(single)) return single
  const events = room.currentState.getStateEvents('m.room.encryption')
  if (!Array.isArray(events)) return null
  return (
    events.find((e: StateEventLike) => {
      const sk =
        typeof e.getStateKey === 'function' ? e.getStateKey() : (e.event?.state_key as string)
      return sk === stateKey
    }) || null
  )
}

/** Сколько общих ключей групп помнить на один набор ключей мессенджера. */
const COMMON_KEY_CACHE_SIZE = 1000

/**
 * Расшифрованные общие ключи групп по id state-события. Ключ один на все
 * сообщения отправителя с этим комплектом участников, а раньше считался
 * заново для каждого сообщения — секунды на группу в сотни человек. Хранится
 * обещание: параллельные расшифровки одной группы ждут один расчёт. Неудача
 * не запоминается.
 */
const commonKeys = new WeakMap<PcryptoService, Map<string, Promise<string | null>>>()

function stateEventId(stateEvent: StateEventLike): string | null {
  const id =
    typeof stateEvent.getId === 'function' ? stateEvent.getId() : stateEvent.event?.event_id
  return typeof id === 'string' && id ? id : null
}

/** Общий ключ, если он уже расшифрован или считается: без сбора участников. */
export function knownGroupCommonKey(
  pcryptoService: PcryptoService | null,
  stateEvent: StateEventLike | null
): Promise<string | null> | null {
  const id = stateEvent ? stateEventId(stateEvent) : null
  return (pcryptoService && id && commonKeys.get(pcryptoService)?.get(id)) || null
}

export function decryptGroupCommonKey(
  pcryptoService: PcryptoService | null,
  stateEvent: StateEventLike | null,
  users: PcryptoUser[]
): Promise<string | null> {
  if (!pcryptoService || !stateEvent) return Promise.resolve(null)
  const known = knownGroupCommonKey(pcryptoService, stateEvent)
  if (known) return known
  const id = stateEventId(stateEvent)
  const pending = decryptCommonKeyOnce(pcryptoService, stateEvent, users)
  if (!id) return pending

  let cache = commonKeys.get(pcryptoService)
  if (!cache) commonKeys.set(pcryptoService, (cache = new Map()))
  if (cache.size >= COMMON_KEY_CACHE_SIZE) cache.delete(cache.keys().next().value!)
  cache.set(id, pending)
  void pending.then((secret) => {
    if (!secret && cache.get(id) === pending) cache.delete(id)
  })
  return pending
}

async function decryptCommonKeyOnce(
  pcryptoService: PcryptoService,
  stateEvent: StateEventLike,
  users: PcryptoUser[]
): Promise<string | null> {
  const raw = stateEvent.event
  const senderId =
    typeof stateEvent.getSender === 'function'
      ? stateEvent.getSender()
      : (raw?.sender as string | undefined)
  const content =
    typeof stateEvent.getContent === 'function'
      ? (stateEvent.getContent() as DecryptableEvent['content'])
      : (raw?.content as DecryptableEvent['content'])
  if (!content?.keys) return null
  const fakeStateEvent: DecryptableEvent = {
    type: 'm.room.encryption',
    sender: senderId ?? undefined,
    content,
  }
  try {
    return await pcryptoService.decryptEvent(fakeStateEvent, users)
  } catch {
    return null
  }
}

/**
 * Раньше требовали msgtype === 'm.encrypted', но это ломалось на исторических
 * сообщениях, где старые клиенты могли отправлять без явного msgtype или с другим.
 * Достаточный сигнал: есть content.hash и body выглядит как hex-кодированный
 * AES-CBC ciphertext (только hex-символы, длина кратна 32 — 1 блок = 16 байт = 32 hex).
 */
export function isGroupEncryptedContent(
  content: { hash?: unknown; body?: unknown } | null | undefined
): boolean {
  if (!content) return false
  if (typeof content.hash !== 'string' || content.hash.length === 0) return false
  if (typeof content.body !== 'string' || content.body.length === 0) return false
  if (content.body.length % 32 !== 0) return false
  return /^[0-9a-fA-F]+$/.test(content.body)
}

/** Same wire format for Bastyon and standalone group messages. */
export async function sealGroup(
  room: RoomLike,
  service: PcryptoService,
  users: PcryptoUser[],
  me: string,
  text: string,
  publish: (
    key: string,
    content: { hash: string; version: number; block: number; keys: string }
  ) => Promise<unknown>,
  strict = false
) {
  const local = getMatrixId(me)
  const hash = computeGroupUsershash(users, local)
  const block = 10
  const version = 2
  const existing = findCommonKeyStateEvent(room, local, hash)
  if (strict && existing && existing.getSender?.() !== me) throw new Error('chat_not_ready')
  let secret = await decryptGroupCommonKey(service, existing, users)
  if (!secret) {
    if (strict && existing) throw new Error('chat_keys_changed')
    secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
      b.toString(16).padStart(2, '0')
    ).join('')
    const encrypted = await service.encryptKey(secret, users, block, version)
    await publish(`pcrypto.${local}.${hash}`, {
      version,
      hash,
      block: encrypted.block,
      keys: encrypted.keys,
    })
  }
  return { body: await encryptTextWithSecret(text, secret), hash, block }
}

import { encryptedText } from '@nextgen/messenger/direct'
import { matrixService } from '../../services/matrix-service'
import { groupReply } from '@nextgen/messenger/group'
import { sealGroup } from '@nextgen/messenger/group-encryption'
import { departedDirectPeer, getAddressFromMatrixId, isTetatetchat } from '../../helpers'
import { getPartnerMatrixId } from '../../room-helpers'
import { within } from '../../lib/within'
import { ROOM_WAIT_TIMEOUT, SEND_ORDER_WAIT } from '../consts'
import { groupCanBeEncrypted } from './encryption-rule'
import type { ChatContext, MxRoom } from './types'
import type { ChatCrypto } from './use-chat-crypto'
import { localEchoId } from './use-local-echo'
/**
 * У получателя нет опубликованных ключей (`profile.k`), поэтому зашифровать для
 * него нечего. Раньше отправка «удавалась», а собеседник видел вечное
 * `*** Encrypted ***` — сообщение было зашифровано только для отправителя (S39).
 */
export class RecipientKeysMissingError extends Error {
  constructor(public readonly recipients: string[]) {
    super('recipient_keys_missing')
    this.name = 'RecipientKeysMissingError'
  }
}

/**
 * Профиль собеседника с ключами не загрузился: нода не ответила. Опубликованы ли
 * ключи, неизвестно — повтор позже может пройти. Раньше это выдавалось за «нет
 * ключей», и человек просил собеседника зайти в приложение зря.
 */
export class RecipientProfilesUnavailableError extends Error {
  constructor(public readonly recipients: string[]) {
    super('recipient_profiles_unavailable')
    this.name = 'RecipientProfilesUnavailableError'
  }
}

/**
 * Проверяет, что у собеседника в личном чате есть ключи для шифрования.
 * `collectPcryptoUsers` молча пропускает тех, у кого в профиле нет `k`, и
 * сообщение уходило зашифрованным только для отправителя (S39). Профиль, который
 * не загрузился, — другая ошибка: ключи могут быть, нода не ответила.
 *
 * Только для личных чатов: в группе прежний клиент шифрует для тех, у кого
 * ключи есть, и отправку не останавливает (запрет `cantchat` у него тоже
 * только для личных).
 */
function assertRecipientsHaveKeys(
  memberIds: string[],
  users: { id: string }[],
  isUnresolved: (memberId: string) => boolean
): void {
  const withKeys = new Set(users.map((u) => u.id))
  const missing = memberIds.filter((id) => !withKeys.has(id))
  if (missing.length === 0) return
  const unresolved = missing.filter(isUnresolved)
  if (unresolved.length > 0) throw new RecipientProfilesUnavailableError(unresolved)
  throw new RecipientKeysMissingError(missing)
}

export function useTextTransport(ctx: ChatContext, chatCrypto: ChatCrypto) {
  const { uiStore, profileCache } = ctx
  const {
    ensurePcryptoInitialized,
    waitForPcrypto,
    pcryptoService,
    getOrderedMemberIds,
    collectPcryptoUsers,
    pickRoomBlock,
    decryptionCache,
  } = chatCrypto

  /** Возвращает Pocketnet-адрес собеседника в личном чате. null — если это не 1-на-1. */
  const getDirectPartnerAddress = (chatId: string): string | null => {
    const room = matrixService.getRoom(chatId)
    if (!room) return null
    if (!isTetatetchat(room)) return null
    const partnerMatrixId = getPartnerMatrixId(room)
    if (!partnerMatrixId) return null
    return getAddressFromMatrixId(partnerMatrixId)
  }

  /** Профиль участника не получен: запрос упал или не дождался ответа ноды. */
  const isUnresolvedMember = (memberId: string): boolean => {
    const address = getAddressFromMatrixId(memberId)
    return !!address && !!profileCache.isUnresolved?.(address)
  }

  /**
   * Ключи участников для шифрования. Профили, которые не загрузились, просим
   * ещё раз: в большой группе или под Tor за отведённое время приходят не все,
   * и участник выпадал из шифрования, как будто ключей у него нет.
   */
  const collectRecipients = async (memberIds: string[]) => {
    const users = await collectPcryptoUsers(memberIds)
    const withKeys = new Set(users.map((u) => u.id))
    const retry = memberIds.some((id) => !withKeys.has(id) && isUnresolvedMember(id))
    return retry ? collectPcryptoUsers(memberIds) : users
  }

  /**
   * Отправка группового зашифрованного сообщения по протоколу bastyon-chat:
   *   1) usershash = md5(<id участников кроме меня, сортировка по dbId>) + "_v13_2"
   *   2) ищем state-событие m.room.encryption со state_key `pcrypto.<my>.<hash>`;
   *      если есть — расшифровываем общий ключ; нет — генерируем и публикуем своё.
   *   3) AES-CBC шифруем тело общим ключом, отправляем m.room.message
   *      { msgtype: 'm.encrypted', body: hex, hash, block: 10 }.
   * Ключ — для участников с опубликованными ключами; у кого их нет, тот это
   * сообщение не прочтёт, но и писать в группу не мешает (как у прежнего клиента).
   */
  const sendGroupMessage = async (
    chatId: string,
    room: MxRoom,
    memberIds: string[],
    text: string,
    extraContent: Record<string, unknown> | undefined,
    txnId: string,
    checkGroup?: () => void
  ) => {
    ensurePcryptoInitialized()
    if (!pcryptoService.value && uiStore.isInitInProgress) await waitForPcrypto()
    if (!pcryptoService.value) throw new Error('PcryptoService not initialized')

    const client = matrixService.getClient()
    if (!client) throw new Error('Matrix client not initialized')
    const myMatrixId = client.getUserId()
    if (!myMatrixId) throw new Error('Missing my matrix id')
    const users = await collectRecipients(memberIds)
    if (!users.some((user) => user.id === myMatrixId))
      throw new Error('My pcrypto keys are not available')
    if (checkGroup) {
      checkGroup()
      assertRecipientsHaveKeys(memberIds, users, isUnresolvedMember)
      if (users.some((user) => user.keys.length !== 12 || !user.dbId))
        throw new Error('recipient_keys_missing')
    }
    const payload = await sealGroup(
      room,
      pcryptoService.value,
      users,
      myMatrixId,
      text,
      (key, content) => {
        checkGroup?.()
        return matrixService.sendStateEvent(chatId, 'm.room.encryption', content, key)
      },
      !!checkGroup
    )
    checkGroup?.()
    return matrixService.sendEncryptedTextMessage(chatId, payload, extraContent, txnId)
  }

  /**
   * Отправка личного (1:1) текста через pcrypto (E2E) — как медиа и группы.
   *
   * P0-2: раньше тет-а-тет шёл сырым `m.text` (открытый текст оседал на
   * homeserver'е matrix.pocketnet.app — разрыв E2E-гарантии). Теперь шифруем так
   * же, как forta.chat `encryptEvent` для tetatet: per-user AES-SIV (ECDH по
   * ключам мессенджера участников), результат — Base64(JSON map) в `body`.
   */
  const sendDirectEncryptedText = async (
    chatId: string,
    room: MxRoom,
    text: string,
    extraContent: Record<string, unknown> | undefined,
    txnId: string,
    checkPartner?: (members?: string[]) => void
  ) => {
    ensurePcryptoInitialized()
    if (!pcryptoService.value && uiStore.isInitInProgress) await waitForPcrypto()
    if (!pcryptoService.value) throw new Error('PcryptoService not initialized')

    const memberIds = getOrderedMemberIds(room, Date.now())
    checkPartner?.(memberIds)
    const users = await collectRecipients(memberIds)
    assertRecipientsHaveKeys(memberIds, users, isUnresolvedMember)
    const block = await pickRoomBlock(room)
    const payload = await encryptedText(pcryptoService.value, text, users, block)
    checkPartner?.()
    return matrixService.sendEncryptedDirectMessage(chatId, payload, extraContent, txnId)
  }

  /**
   * Комната для отправки. Чат открывается из списка прошлого запуска раньше,
   * чем клиент войдёт и узнает о комнатах, — и написанное сразу падало с
   * «Room not found». Ждём первого синка, как и загрузка истории.
   */
  const roomForSend = async (chatId: string): Promise<MxRoom | null> => {
    const deadline = Date.now() + ROOM_WAIT_TIMEOUT
    for (;;) {
      const room = matrixService.getRoom(chatId)
      if (room) return room
      const synced =
        !!matrixService.getClient() &&
        (uiStore.syncState === 'PREPARED' || uiStore.syncState === 'SYNCING')
      if (synced || Date.now() > deadline) return null
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
  }

  /** Хвост очереди отправки каждого чата. */
  const sendQueues = new Map<string, Promise<unknown>>()

  /**
   * Сообщения чата уходят по очереди — в том порядке, в каком их написали.
   * Шифрование у каждого своё по времени: без очереди второе, написанное
   * следом, могло обогнать первое. Зависшее не держит остальных дольше
   * SEND_ORDER_WAIT.
   */
  const inOrder = <T>(chatId: string, job: () => Promise<T>): Promise<T> => {
    const prev = sendQueues.get(chatId)
    const run = prev ? within(prev, SEND_ORDER_WAIT).then(job) : job()
    const tail = run.catch(() => {})
    sendQueues.set(chatId, tail)
    void tail.then(() => {
      if (sendQueues.get(chatId) === tail) sendQueues.delete(chatId)
    })
    return run
  }

  /**
   * Базовая отправка текста: тет-а-тет → per-user pcrypto (E2E), закрытая
   * группа до 50 участников → протокол общего ключа. Публичная или большая
   * группа → обычный `m.text`, как у прежнего клиента (`groupCanBeEncrypted`).
   * В личном чате сырой `m.text` не отправляется никогда (P0-2).
   * `extraContent` — relation-метаданные (m.relates_to для ответа) подмешиваются
   * во внешний (открытый) content зашифрованного сообщения.
   */
  const sendTextContent = async (
    chatId: string,
    text: string,
    extraContent?: Record<string, unknown>,
    txnId: string = matrixService.makeTxnId(),
    options: {
      group?: { ids: string[]; check: () => void }
      checkDirect?: () => void
      directPartner?: string
      meshPartner?: string
      requireEncryption?: boolean
      transfer?: { fromAddress: string; toAddress: string }
    } = {}
  ) => {
    const owner = ctx.authStore.address
    const checkPartner = (members?: string[]) => {
      options.checkDirect?.()
      const peer = options.directPartner ?? options.meshPartner
      if (!peer) return
      const current = matrixService.getRoom(chatId)
      const ids: string[] | null = members ?? (current && getOrderedMemberIds(current, Date.now()))
      if (
        !owner ||
        owner !== ctx.authStore.address ||
        !current ||
        (options.meshPartner && current.getMyMembership?.() !== 'join') ||
        (current.getInvitedAndJoinedMemberCount?.() ?? current.getJoinedMembers?.().length) !== 2 ||
        !ids ||
        ids.length !== 2 ||
        !ids.includes(matrixService.getClient()?.getUserId() ?? '') ||
        !ids.some((id) => getAddressFromMatrixId(id) === peer) ||
        getDirectPartnerAddress(chatId) !== peer
      )
        throw new Error('Mesh exchange participants changed')
    }
    await roomForSend(chatId)
    // Address exchange must never accept an invitation on the user's behalf.
    if (options.meshPartner) checkPartner()
    else await matrixService.joinIfInvited(chatId)
    const room = matrixService.getRoom(chatId)
    // Без комнаты шифрование невозможно (нет участников/ключей). Не деградируем к
    // открытому тексту — бросаем, как это делает и медиа-путь.
    if (!room) throw new Error('Room not found')
    await room.loadMembersIfNeeded?.()
    if (departedDirectPeer(room, matrixService.getClient()?.getUserId?.()))
      throw new Error('Direct recipient left')
    // До выбора транспорта эхо считается приватным, чтобы не запрашивать превью.
    const localId = localEchoId(chatId, txnId)
    const echo = ctx.messages[chatId]?.find((m) => m.id === localId)
    checkPartner()
    const direct = isTetatetchat(room)
    const group =
      options.group ??
      groupReply(
        matrixService.getClient(),
        chatId,
        () => owner === ctx.authStore.address && matrixService.getRoom(chatId) === room
      )
    group?.check()
    if (group && direct) throw new Error('chat_not_ready')
    // За время проведения транзакции или до повтора могла смениться сессия или комната.
    const transfer = options.transfer
    if (
      transfer &&
      (!direct ||
        !ctx.authStore.isUserAuthenticated ||
        ctx.authStore.address !== transfer.fromAddress ||
        getDirectPartnerAddress(chatId) !== transfer.toAddress)
    )
      throw new Error('Transfer participants changed')
    let memberIds: string[] = []
    if (!direct && options.directPartner) throw new Error('chat_not_ready')
    if (!direct) {
      memberIds = group?.ids ?? getOrderedMemberIds(room, Date.now())
      if (!groupCanBeEncrypted(room, memberIds.length)) {
        if (options.requireEncryption)
          throw new Error('Cannot edit encrypted text in a public room')
        if (echo) echo.encrypted = false
        return matrixService.sendMessage(chatId, text, extraContent, txnId)
      }
    }
    // Свой текст известен: копия события в ленте показывает его сразу, без
    // расшифровки. Иначе у первого сообщения группы (ключ комнаты приходит
    // синком позже отправки) вместо текста стояло «*** Encrypted Message ***».
    if (echo) echo.encrypted = true
    decryptionCache.set(localId, text)
    const res = direct
      ? await sendDirectEncryptedText(chatId, room, text, extraContent, txnId, checkPartner)
      : await sendGroupMessage(chatId, room, memberIds, text, extraContent, txnId, group?.check)
    const eventId = res?.event_id
    if (typeof eventId === 'string' && !decryptionCache.has(eventId)) {
      decryptionCache.set(eventId, text)
      decryptionCache.persist(matrixService.getClient()?.getUserId(), eventId, text)
    }
    return res
  }

  return { sendTextContent, getDirectPartnerAddress, inOrder }
}

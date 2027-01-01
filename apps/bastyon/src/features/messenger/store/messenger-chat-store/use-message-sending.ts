import { RoomPrivacyChanged } from './encryption-rule'
// Отправка текстовых сообщений (личных и групповых по протоколу общего ключа),
// реакций и PKOIN-донатов. Медиа-вложения — в use-media-sending.

import { UserError } from '@/helpers/common/user-error'
import { t } from '@/i18n'
import { appToast } from '@/services/toast/app-toast'
import { playSound } from '@/services/app-sounds'

import { matrixService } from '../../services/matrix-service'
import type { Message } from '../../types'
import { markDeleted } from '../../lib/chat-history'
import {
  useTextTransport,
  RecipientKeysMissingError,
  RecipientProfilesUnavailableError,
} from './use-text-transport'
import { departedDirectPeer } from '../../helpers'
import { canEditText } from '../../lib/message-selection'
export { RecipientKeysMissingError, RecipientProfilesUnavailableError }
export { groupCanBeEncrypted } from './encryption-rule'
import { pushOptimistic } from './media-sending-helpers'
import type { ChatContext } from './types'
import type { ChatCrypto } from './use-chat-crypto'
import { localEchoId } from './use-local-echo'
import { noteFailure, dispatching } from './txn-state'
import { chatSession } from './session'
import { roomEncrypts } from './encryption-rule'
import { isTetatetchat } from '../../helpers'
import { createOutbox, releaseMediaUrls, type Outbox } from './outbox'
import { txnIdOf, txnState } from './txn-state'
import {
  pkoinTransferContent,
  pkoinTransferText,
  type SendPkoinPayload,
} from '../../lib/pkoin-transfer'

/**
 * Транзакция ушла в сеть, а сообщение о ней в Matrix — нет. Носит txid и
 * payload, чтобы UI предложил повторить ТОЛЬКО сообщение (аудит V2: раньше
 * повторная кнопка «Отправить» делала вторую транзакцию).
 */
export class PkoinMessageDeliveryError extends Error {
  constructor(
    public readonly txid: string,
    public readonly payload: SendPkoinPayload,
    cause: unknown
  ) {
    super('pkoin_message_not_delivered', { cause })
    this.name = 'PkoinMessageDeliveryError'
  }
}

export function useMessageSending(
  ctx: ChatContext,
  chatCrypto: ChatCrypto,
  outbox: Outbox = createOutbox(ctx.messages)
) {
  const { messages, authStore } = ctx
  const { inOrder, sendTextContent, getDirectPartnerAddress } = useTextTransport(ctx, chatCrypto)

  async function editMessage(chatId: string, eventId: string, value: string) {
    const text = value.trim()
    const original = messages[chatId]?.find((m) => m.id === eventId)
    const me = ctx.currentUser.value.id
    if (
      !original ||
      !text ||
      !canEditText(original, me) ||
      matrixService.getClient()?.getUserId() !== me
    )
      throw new Error('Cannot edit this message')
    if (text === original.text) return
    const before = original.editedAt
    await sendTextContent(
      chatId,
      text,
      { 'm.relates_to': { rel_type: 'm.replace', event_id: eventId } },
      undefined,
      { requireEncryption: original.encrypted }
    )
    // Синхронизация могла уже обновить или удалить исходное сообщение.
    if (messages[chatId]?.includes(original) && !original.deleted && original.editedAt === before) {
      original.text = text
      original.editedAt = Date.now()
    }
  }
  /**
   * Сообщение ушло: эхо получает настоящий id события, по нему его можно
   * ответить и удалить. Если SDK уже переименовал эхо или настоящее событие
   * пришло синком раньше, второе копией не остаётся.
   */
  const markSent = (chatId: string, localId: string, eventId: unknown) => {
    const list = messages[chatId]
    if (!list) return
    const idx = list.findIndex((m) => m.id === localId)
    const real = typeof eventId === 'string' ? list.find((m) => m.id === eventId) : undefined
    if (real) {
      real.status = 'sent'
      if (idx !== -1) list.splice(idx, 1)
      return
    }
    if (idx === -1) return
    if (typeof eventId === 'string') list[idx]!.id = eventId
    list[idx]!.status = 'sent'
  }

  /**
   * Отправка текста с локальным эхо. Поле ввода очищается сразу, поэтому без
   * эхо неудачная отправка просто теряла текст: статус всегда был `sent`,
   * ошибка уходила в консоль, повторить было нечем (S35).
   *
   * Id эхо — как у копии события в SDK (`~<комната>:<txnId>`): лента видит одно
   * сообщение. Раньше эхо снималось после отправки, а копия SDK оставалась со
   * своим id и при повторном открытии чата добавлялась к настоящему событию.
   */
  const sendMessage = async (chatId: string, text: string) => {
    const session = chatSession(ctx)
    const txnId = matrixService.makeTxnId()
    const localId = localEchoId(chatId, txnId)
    const optimistic: Message = {
      id: localId,
      chatId,
      senderId: ctx.currentUser.value.id,
      senderName: ctx.currentUser.value.name,
      text,
      type: 'text',
      rawContent: null,
      encrypted: true,
      delivery: { txnId, uncertain: false },
      timestamp: Date.now(),
      read: true,
      status: 'sending',
    }
    pushOptimistic(messages, chatId, optimistic)

    try {
      const res = await inOrder(chatId, () => sendTextContent(chatId, text, undefined, txnId))
      if (!session.current()) return
      markSent(chatId, localId, res?.event_id)
    } catch (e) {
      if (!session.current()) return
      console.error('[ChatStore] Ошибка отправки сообщения:', e)
      const failed = messages[chatId]?.find((m) => m.id === localId)
      if (failed) {
        noteFailure(failed, e)
        failed.status = 'failed'
        // Переживёт перезапуск: текст в поле ввода уже стёрт.
        void outbox.keep(failed)
      }
      // У собеседника нет опубликованных ключей — объясняем, иначе повтор
      // будет так же бесполезен (S39).
      if (e instanceof RoomPrivacyChanged)
        appToast.error({ message: t('appMsg.messenger.roomPrivacyChanged') })
      if (e instanceof RecipientKeysMissingError) {
        appToast.error({ message: t('appMsg.messenger.recipientNoKeys') })
      } else if (e instanceof RecipientProfilesUnavailableError) {
        appToast.error({ message: t('appMsg.messenger.recipientKeysUnavailable') })
      }
    }
  }

  /**
   * Повторная отправка сообщения, которое не ушло. Текст берём из самого
   * неудавшегося эхо, так что второй транзакции/дубля не возникает (S35).
   */
  const retryMessage = async (chatId: string, messageId: string) => {
    const list = messages[chatId]
    const failed = list?.find((m) => m.id === messageId)
    if (!failed || failed.status !== 'failed' || failed.type !== 'text') return

    // Запрос мог дойти до сервера, а оборваться только ответ. Повтор — с прежним
    // txnId (txn-state): сервер узнаёт транзакцию и возвращает то же событие.
    // Новая транзакция дала бы всем участникам дубль, навсегда.
    const session = chatSession(ctx)
    const prevTxn = txnIdOf(chatId, messageId)
    const state = prevTxn ? txnState(chatId, prevTxn) : ({ kind: 'unknown' } as const)
    if (state.kind === 'delivered') {
      markSent(chatId, messageId, state.eventId)
      void outbox.forget(messageId)
      return
    }
    // SDK ещё отправляет ту же копию: чем кончится, скажет Room.localEchoUpdated.
    if (state.kind === 'pending') return

    // Копия в SDK — повторяет сама себя; нет копии (перезапуск, ключи не
    // нашлись) — шифруем заново, но под тем же txnId.
    const txnId = prevTxn ?? matrixService.makeTxnId()
    const localId = localEchoId(chatId, txnId)
    failed.id = localId
    failed.status = 'sending'
    try {
      if (
        departedDirectPeer(matrixService.getRoom(chatId), matrixService.getClient()?.getUserId?.())
      )
        throw new Error('Direct recipient left')
      const room = matrixService.getRoom(chatId)
      if (
        state.kind === 'unsent' &&
        (failed.directOnly || failed.encrypted) &&
        (!room ||
          (failed.directOnly && !isTetatetchat(room)) ||
          !roomEncrypts(room, chatCrypto.getOrderedMemberIds(room, Date.now())))
      )
        throw new RoomPrivacyChanged()
      if (state.kind === 'unsent') {
        if (
          room &&
          failed.audience &&
          failed.audience !==
            JSON.stringify([...chatCrypto.getOrderedMemberIds(room, Date.now())].sort())
        )
          throw new RoomPrivacyChanged()
        dispatching(failed, txnId)
      }
      const res =
        state.kind === 'unsent'
          ? await state.resend()
          : await sendTextContent(chatId, failed.text, undefined, txnId, {
              requireEncryption: failed.encrypted ?? true,
            })
      if (!session.current()) return
      markSent(chatId, localId, res?.event_id)
      void outbox.forget(localId)
    } catch (e) {
      if (!session.current()) return
      if (e instanceof RoomPrivacyChanged)
        appToast.error({ message: t('appMsg.messenger.roomPrivacyChanged') })
      console.error('[ChatStore] Повтор отправки не удался:', e)
      const again = messages[chatId]?.find((m) => m.id === localId)
      if (again && again.status === 'sending') {
        noteFailure(again, e)
        again.status = 'failed'
        void outbox.keep(again)
      }
    } finally {
      // Id без txnId (старая запись) сменился: на устройстве оно лежало под прежним.
      if (session.current() && localId !== messageId) void outbox.forget(messageId)
    }
  }

  /**
   * Удалить неотправленное: из ленты, с устройства и копию в SDK. На сервере
   * его нет, поэтому удаление — только здесь.
   */
  const discardMessage = async (chatId: string, messageId: string) => {
    const list = messages[chatId]
    const idx = list?.findIndex((m) => m.id === messageId) ?? -1
    const message = idx >= 0 ? list![idx] : undefined
    if (!message || message.status !== 'failed') return
    list!.splice(idx, 1)
    releaseMediaUrls(message)
    try {
      const txnId = txnIdOf(chatId, messageId)
      const state = txnId ? txnState(chatId, txnId) : null
      if (state?.kind === 'unsent') state.cancel()
    } catch (e) {
      console.warn('[ChatStore] Копию неотправленного в SDK не убрать:', e)
    }
    await outbox.forget(messageId)
  }

  /**
   * Ответ на сообщение (Matrix m.in_reply_to). Тело шифруется как обычное
   * сообщение; добавляется только non-sensitive relation с event_id оригинала.
   */
  const replyToMessage = async (chatId: string, text: string, replyToEventId: string) => {
    try {
      await sendTextContent(chatId, text, {
        'm.relates_to': { 'm.in_reply_to': { event_id: replyToEventId } },
      })
    } catch (e) {
      console.error('[ChatStore] Ошибка отправки ответа:', e)
      throw e
    }
  }

  /**
   * Удаление у всех (redaction) — своего или, если права в комнате позволяют,
   * чужого: в ленте остаётся отметка «Вы удалили». Сообщение, которого на
   * сервере уже нет, стирается с устройства, а собеседникам уходит событие
   * lib/archive-redact — у кого есть копия, сотрётся и у них.
   */
  const deleteMessage = async (chatId: string, eventId: string) => {
    const session = chatSession(ctx)
    const localOnly = !!messages[chatId]?.find((m) => m.id === eventId)?.localOnly
    try {
      await matrixService.redactEvent(chatId, eventId, 'deleted')
    } catch (e) {
      if (!localOnly) {
        console.error('[ChatStore] Ошибка удаления сообщения:', e)
        throw e
      }
      // Сервер не знает этого события и не принял удаление — копии на устройстве это не мешает.
      console.warn('[ChatStore] Удаление сохранённого сообщения не дошло до сервера:', e)
    }
    session.check()
    if (localOnly) {
      // Удаление стёртого сервер собеседнику не отдаёт — для его копии своё событие.
      await matrixService.sendArchiveRedact(chatId, [eventId])
      session.check()
    }
    markDeleted(messages[chatId], eventId, { by: ctx.currentUser.value.id, at: Date.now() })
    await ctx.archive.remove(chatId, [eventId])
  }

  const sendReaction = async (chatId: string, eventId: string, key: string) => {
    const msg = messages[chatId]?.find((m) => m.id === eventId)
    if (!msg || msg.deleted) return
    msg.reactions ??= []
    const reactions = msg.reactions
    let reaction = reactions.find((r) => r.key === key)
    if (reaction?.my) return
    if (!reaction) {
      reactions.push({ key, count: 0 })
      reaction = reactions[reactions.length - 1]!
    }
    reaction.count++
    reaction.my = true
    try {
      await matrixService.sendReaction(chatId, eventId, key)
    } catch (e) {
      // Не заменяем обновления, которые уже пришли из Matrix.
      const index = reactions.indexOf(reaction)
      if (msg.reactions === reactions && index >= 0 && reaction.my) {
        reaction.my = false
        if (--reaction.count <= 0) reactions.splice(index, 1)
      }
      appToast.error({ message: t('messenger.notSent') })
      console.error('[ChatStore] Ошибка отправки реакции:', e)
    }
  }

  /**
   * Сообщение о переводе — зашифрованное, как любой текст. Раньше оно уходило
   * сырым `m.text`: заметку к переводу сервер Matrix хранил открытым текстом.
   * Отдельно — и для повтора после PkoinMessageDeliveryError: второй
   * транзакции не будет.
   */
  const sendPkoinMessage = async (chatId: string, payload: SendPkoinPayload): Promise<void> => {
    await sendTextContent(
      chatId,
      pkoinTransferText(payload.amount, payload.message),
      pkoinTransferContent(payload),
      undefined,
      { transfer: payload }
    )
  }

  /**
   * Отправка PKOIN-доната в личный чат:
   *  1) собираем UTXO отправителя, выбираем подходящие;
   *  2) строим/подписываем транзакцию (buildTransferTransaction);
   *  3) шлём через sendrawtransactionwithmessage;
   *  4) пишем в комнату зашифрованное сообщение о переводе (sendPkoinMessage).
   * Работает только в личных чатах. Возвращает txid либо null.
   */
  const sendPkoin = async (
    chatId: string,
    amount: number,
    messageText?: string
  ): Promise<string | null> => {
    if (!authStore.isUserAuthenticated) {
      console.error('[ChatStore] sendPkoin: not authenticated')
      return null
    }
    const fromAddress = authStore.address
    const keyPair = authStore.keyPair
    if (!fromAddress || !keyPair) {
      console.error('[ChatStore] sendPkoin: missing address or keypair')
      return null
    }
    const toAddress = getDirectPartnerAddress(chatId)
    if (!toAddress) {
      console.error('[ChatStore] sendPkoin: partner address unavailable (not a direct chat?)')
      return null
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      console.error('[ChatStore] sendPkoin: invalid amount', amount)
      return null
    }

    try {
      const [
        { getUnspents, filterAvailableUnspents, selectAndLockUnspents },
        { buildTransferTransaction },
        { sendTransactionWithMessage },
        { transferFee },
      ] = await Promise.all([
        import('@/blockchain/core/transactions/unspents-manager'),
        import('@/blockchain/core/transactions/transaction-builder'),
        import('@/blockchain/core/transactions/transaction-sender'),
        import('@nextgen/pocketnet/wallet/transfer-fee'),
      ])

      const rawUnspents = await getUnspents(fromAddress, 1, 9999999)
      const unspents = filterAvailableUnspents(rawUnspents, false)
      // Комиссия перевода считается от размера: с одним сатоши сеть отвечает
      // -26. Сообщение в OP_RETURN не кладём, поэтому messageBytes нет.
      const estimatedFee = transferFee({ inputs: 1, outputs: 1 })
      const requiredAmount = amount + estimatedFee
      const selected = selectAndLockUnspents(unspents, requiredAmount) // лок входов (S6)
      if (!selected.length) throw new UserError(t('appMsg.messenger.insufficientFunds'))

      const built = await buildTransferTransaction({
        unspents: selected,
        fromAddress,
        sourceAddresses: [fromAddress],
        keyPair,
        outputs: [{ address: toAddress, amount }],
        fee: transferFee({ inputs: selected.length, outputs: 1 }),
        // Заметка к переводу уходит собеседнику только в зашифрованном
        // сообщении чата ниже. В транзакцию её не кладём: сообщение перевода
        // пишется в OP_RETURN и стало бы публичным в блокчейне.
        message: '',
        feemode: 'exclude',
      })

      const txid = await sendTransactionWithMessage({
        hex: built.hex,
        messageData: built.messageData,
        operationType: 'transaction',
        pending: { address: toAddress, amount },
      })
      // Монеты ушли — даже если сообщение о переводе ниже не дойдёт.
      playSound('coin')

      // Фаза 2: сообщение в комнату. С этого момента деньги уже ушли — любая
      // ошибка ниже НЕ должна приводить к повторной транзакции.
      const payload: SendPkoinPayload = {
        txid,
        amount,
        fromAddress,
        toAddress,
        message: messageText,
      }
      try {
        await sendPkoinMessage(chatId, payload)
      } catch (e) {
        console.error('[ChatStore] sendPkoin: tx sent, chat message failed:', e)
        throw new PkoinMessageDeliveryError(txid, payload, e)
      }

      return txid
    } catch (e) {
      console.error('[ChatStore] sendPkoin failed:', e)
      throw e
    }
  }

  return {
    getDirectPartnerAddress,
    sendTextContent,
    sendMessage,
    retryMessage,
    discardMessage,
    replyToMessage,
    editMessage,
    deleteMessage,
    sendReaction,
    sendPkoin,
    sendPkoinMessage,
  }
}

export type MessageSending = ReturnType<typeof useMessageSending>

import { RoomPrivacyChanged } from './encryption-rule'
// Отправка медиа-вложений (аудио/изображения/видео/файлы): оптимистичное
// сообщение → шифрование per-message ключом → загрузка через matrixService.
// В публичную группу и группу от 50 участников вложение уходит открыто, как
// у прежнего клиента и как текст (encryption-rule). Текстовые сообщения и
// реакции — в use-message-sending.

import { protectOperation } from '@/features/navigation/reload-guard'
import { matrixService } from '../../services/matrix-service'
import { encryptAudioBlob, sealWaveform } from '../../services/encryption-service'
import { decodeVoice, hasWaveformShape, waveformToInfo } from '../../lib/voice-waveform'
import { encryptBlobWithRandomKey, wrapKeyForRoom } from '../../services/media-encrypt'
import {
  extractImageDimensions,
  extractVideoMetadata,
  prepareChatPhoto,
  stripPhotoMetadata,
} from '../../services/media-metadata'
import { chatSession } from './session'
import {
  assertRecipientsHaveKeys,
  RecipientKeysMissingError,
  RecipientProfilesUnavailableError,
} from './recipient-keys'
import { t } from '@/i18n'
import { appToast } from '@/services/toast/app-toast'
import { getAddressFromMatrixId, isTetatetchat } from '../../helpers'
import { DEFAULT_ENCRYPTION_BLOCK } from '../consts'
import type { Message } from '../../types'
import type { ChatContext } from './types'
import type { ChatCrypto } from './use-chat-crypto'
import { departedDirectPeer } from '../../helpers'
import { roomEncrypts } from './encryption-rule'
import {
  createProgressHandler,
  makeTempId,
  markSendingFailed,
  pushOptimistic,
  removeOptimistic,
  revokeObjectUrlQuiet,
} from './media-sending-helpers'
import { createOutbox, mediaUrl, releaseMediaUrls, type MediaPayload, type Outbox } from './outbox'
import { txnState, dispatching, noteFailure } from './txn-state'

// Лимиты согласованы с bastyon-chat (input/index.js:141, 163): фото — 100 МБ, файлы — 25 МБ.
// Тот же лимит применяется к видео (которые сейчас уходят как m.file).
/** Больше в чат не отправить: чат-сервер не примет. Больше файла — через IPFS. */
export const IMAGE_SIZE_LIMIT_BYTES = 100 * 1024 * 1024
export const FILE_SIZE_LIMIT_BYTES = 25 * 1024 * 1024

/** Что загрузить: файл как есть или зашифрованный, с ключами для участников. */
interface SealedMedia {
  blob: Blob
  size: number
  secrets?: Awaited<ReturnType<typeof wrapKeyForRoom>>
  block?: number
}

export function useMediaSending(
  ctx: ChatContext,
  chatCrypto: ChatCrypto,
  outbox: Outbox = createOutbox(ctx.messages)
) {
  const { messages, currentUser, uiStore } = ctx
  const {
    ensurePcryptoInitialized,
    waitForPcrypto,
    pcryptoService,
    getOrderedMemberIds,
    collectPcryptoUsers,
    getCurrentBlockHeight,
    pickRoomBlock,
  } = chatCrypto

  /**
   * Общий preflight: клиент поднят, pcrypto инициализирован (или дожидаемся
   * во время init), комната есть и участники подгружены.
   */
  const prepareRoom = async (
    chatId: string
  ): Promise<NonNullable<ReturnType<typeof matrixService.getRoom>>> => {
    const session = chatSession(ctx)
    const client = matrixService.getClient()
    if (!client) throw new Error('Matrix client not initialized')

    ensurePcryptoInitialized()
    if (!pcryptoService.value && uiStore.isInitInProgress) await waitForPcrypto()

    session.check()
    const room = matrixService.getRoom(chatId)
    if (!room) throw new Error('Room not found')
    await room.loadMembersIfNeeded?.()
    session.check()
    if (departedDirectPeer(room, client.getUserId?.())) throw new Error('Direct recipient left')
    return room
  }

  /**
   * Фото, видео, файл: шифруем случайным ключом, ключ — участникам. В открытую
   * группу — файл как есть: ключи на сотни человек прежний клиент не делал, и
   * его участники открытое вложение и ждут.
   */
  const recipients = async (ids: string[], direct: boolean) => {
    let users = await collectPcryptoUsers(ids)
    if (!direct) return users
    const unresolved = (id: string) =>
      !!ctx.profileCache?.isUnresolved?.(getAddressFromMatrixId(id) || '')
    if (ids.some((id) => !users.some((u) => u.id === id) && unresolved(id)))
      users = await collectPcryptoUsers(ids)
    if (ids.length !== 2) throw new Error('Direct chat not ready')
    assertRecipientsHaveKeys(ids, users, unresolved)
    return users
  }

  const sealForRoom = async (
    room: NonNullable<ReturnType<typeof matrixService.getRoom>>,
    memberIds: string[],
    encrypted: boolean,
    direct: boolean,
    file: Blob
  ): Promise<SealedMedia> => {
    if (!encrypted) return { blob: file, size: file.size }
    const users = await recipients(memberIds, direct)
    const block = await pickRoomBlock(room)
    const { encryptedBlob, secretStr } = await encryptBlobWithRandomKey(file)
    const secrets = await wrapKeyForRoom(pcryptoService.value!, secretStr, users, block)
    return { blob: encryptedBlob, size: encryptedBlob.size, secrets, block }
  }

  const find = (chatId: string, id: string): Message | undefined =>
    messages[chatId]?.find((m) => m.id === id)

  /**
   * Загрузить вложение и отправить событие. Шифрование — по составу комнаты на
   * момент отправки: при повторе в чат могли прийти или уйти люди.
   */
  const deliver = async (chatId: string, id: string, payload: MediaPayload): Promise<void> => {
    // Одна транзакция на все попытки (у записей до txnId — с этой попытки):
    // сообщение, которое на деле дошло, повтор не задвоит (txn-state).
    const session = chatSession(ctx)
    const earlier = payload.txnId
    const txnId = (payload.txnId ??= matrixService.makeTxnId())
    const message = find(chatId, id)
    if (message && !earlier) message.delivery = { txnId, uncertain: false }
    const state = earlier ? txnState(chatId, earlier) : null
    if (state?.kind === 'delivered') return
    if (state?.kind === 'pending') throw new Error('media message is still being sent')
    const room = await prepareRoom(chatId)
    session.check()
    const direct = isTetatetchat(room)
    const memberIds = getOrderedMemberIds(room, Date.now())
    const encrypted = roomEncrypts(room, memberIds)
    if ((payload.directOnly && !direct) || (payload.requireEncryption && !encrypted))
      throw new RoomPrivacyChanged()
    // Check the actual encryption audience, including on restored outbox entries.
    if (payload.expectedRecipient !== undefined) {
      const self = session.user
      const partner = memberIds.find((id) => id !== self)
      if (
        !direct ||
        !encrypted ||
        !self ||
        ctx.profileCache?.changedKeyPeers[payload.expectedRecipient] ||
        memberIds.length !== 2 ||
        !memberIds.includes(self) ||
        !partner ||
        getAddressFromMatrixId(partner) !== payload.expectedRecipient
      )
        throw new RoomPrivacyChanged()
    }
    payload.requireEncryption = encrypted
    payload.directOnly = direct
    const audience = JSON.stringify([...memberIds].sort())
    if (message) {
      if (message.audience && message.audience !== audience) throw new RoomPrivacyChanged()
      message.encrypted = encrypted
      if (encrypted) message.audience = audience
    }
    const check = () => {
      session.check()
      if (payload.expectedRecipient && ctx.profileCache?.changedKeyPeers[payload.expectedRecipient])
        throw new RoomPrivacyChanged()
      if (
        encrypted &&
        audience !== JSON.stringify([...getOrderedMemberIds(room, Date.now())].sort())
      )
        throw new RoomPrivacyChanged()
      if (
        isTetatetchat(room) !== direct ||
        encrypted !== roomEncrypts(room, getOrderedMemberIds(room, Date.now()))
      )
        throw new RoomPrivacyChanged()
    }
    const beforeSend = () => {
      check()
      dispatching(message, txnId)
    }
    if (state?.kind === 'unsent') {
      if (
        departedDirectPeer(matrixService.getRoom(chatId), matrixService.getClient()?.getUserId?.())
      )
        throw new Error('Direct recipient left')
      // Вложение уже загружено, событие собрано: SDK повторяет его как есть.
      beforeSend()
      await state.resend()
      return
    }

    const onProgress = createProgressHandler(messages, chatId, id)
    const info = find(chatId, id)?.info

    const mimetype = payload.blob.type
    const name = payload.name || payload.kind

    switch (payload.kind) {
      case 'audio': {
        const audio = {
          txnId,
          beforeSend,
          name,
          mimetype: mimetype || 'audio/webm',
          duration: payload.duration || 0,
        }
        // Волна — по самой записи (плеер своего голосового её уже разобрал).
        const samples = (await decodeVoice(payload.blob))?.samples
        const wave = samples && hasWaveformShape(samples) ? samples : undefined
        if (!encrypted) {
          check()
          await matrixService.sendAudio(
            chatId,
            {
              ...audio,
              blob: payload.blob,
              size: payload.blob.size,
              ...(wave ? { waveform: waveformToInfo(wave) } : {}),
            },
            onProgress
          )
          return
        }
        const users = await recipients(memberIds, direct)
        const block = isTetatetchat(room)
          ? DEFAULT_ENCRYPTION_BLOCK
          : (await getCurrentBlockHeight()) || DEFAULT_ENCRYPTION_BLOCK
        const { encryptedBlob, secretStr } = await encryptAudioBlob(payload.blob)
        const version = 2
        const secrets = await pcryptoService.value!.encryptKey(secretStr, users, block, version)
        const waveformEncrypted = wave ? await sealWaveform(wave, secretStr) : undefined
        check()
        await matrixService.sendAudio(
          chatId,
          {
            ...audio,
            blob: encryptedBlob,
            size: encryptedBlob.size,
            secrets,
            block,
            ...(waveformEncrypted ? { waveformEncrypted } : {}),
          },
          onProgress
        )
        return
      }
      case 'image': {
        const sealed = await sealForRoom(room, memberIds, encrypted, direct, payload.blob)
        check()
        await matrixService.sendImage(
          chatId,
          {
            ...sealed,
            txnId,
            beforeSend,
            name,
            mimetype: mimetype || 'image/jpeg',
            width: info?.w,
            height: info?.h,
          },
          onProgress
        )
        return
      }
      case 'video': {
        const poster = payload.poster
        const sealed = await sealForRoom(room, memberIds, encrypted, direct, payload.blob)
        // Never upload a clear frame of an encrypted clip, even if membership changes.
        const thumbnail = poster
          ? await sealForRoom(room, memberIds, encrypted, direct, poster).catch(() => null)
          : null
        check()
        const posterMxcUrl =
          thumbnail && (!sealed.secrets || thumbnail.secrets)
            ? await matrixService
                .uploadContent(thumbnail.blob, { name: 'poster.jpg', type: thumbnail.blob.type })
                .catch(() => null)
            : null
        check()
        await matrixService.sendVideo(
          chatId,
          {
            ...sealed,
            txnId,
            beforeSend,
            name,
            mimetype: mimetype || 'video/mp4',
            duration: payload.duration,
            width: info?.w || undefined,
            height: info?.h || undefined,
            thumbnailUrl: posterMxcUrl || undefined,
            thumbnailMimetype: poster?.type || 'image/jpeg',
            thumbnailSize: thumbnail?.size,
            thumbnailSecrets: thumbnail?.secrets,
          },
          onProgress
        )
        return
      }
      case 'file': {
        const sealed = await sealForRoom(room, memberIds, encrypted, direct, payload.blob)
        check()
        await matrixService.sendFile(
          chatId,
          { ...sealed, txnId, beforeSend, name, mimetype: mimetype || 'application/octet-stream' },
          onProgress
        )
      }
    }
  }

  /**
   * Отправка с уборкой: ушло — оптимистичное сообщение и ссылки на вложение
   * уходят (настоящее придёт из Matrix); не ушло — сообщение остаётся с
   * «Повторить», а вложение — в outbox, в том числе на устройстве.
   */
  const run = async (chatId: string, id: string, payload: MediaPayload): Promise<void> => {
    const session = chatSession(ctx)
    try {
      await protectOperation(deliver(chatId, id, payload))
      if (!session.current()) return
      const sent = find(chatId, id)
      removeOptimistic(messages, chatId, id)
      if (sent) releaseMediaUrls(sent)
      void outbox.forget(id)
    } catch (e) {
      if (!session.current()) return
      if (e instanceof RoomPrivacyChanged)
        appToast.error({ message: t('appMsg.messenger.roomPrivacyChanged') })
      if (e instanceof RecipientKeysMissingError)
        appToast.error({ message: t('appMsg.messenger.recipientNoKeys') })
      if (e instanceof RecipientProfilesUnavailableError)
        appToast.error({ message: t('appMsg.messenger.recipientKeysUnavailable') })
      console.error('[ChatStore] Ошибка отправки вложения:', e)
      const failed = markSendingFailed(messages, chatId, id)
      if (failed) {
        noteFailure(failed, e)
        void outbox.keep(failed)
      }
    }
  }

  /** Оптимистичное сообщение — сразу, до подготовки комнаты (участники грузятся по сети). */
  const start = (chatId: string, payload: MediaPayload, message: Omit<Message, 'id'>) => {
    const id = makeTempId()
    outbox.hold(id, payload)
    pushOptimistic(messages, chatId, { ...message, id })
    return run(chatId, id, payload)
  }

  const draft = (
    chatId: string,
    type: NonNullable<Message['type']>,
    url: string | undefined,
    info: Message['info']
  ): Omit<Message, 'id'> => ({
    chatId,
    senderId: currentUser.value.id,
    senderName: currentUser.value.name,
    text: '',
    type,
    url,
    info: { ...info, uploadProgress: 0 },
    rawContent: null,
    timestamp: Date.now(),
    read: true,
    status: 'sending',
  })

  // Голосовое: Blob — в local-media, плеер берёт его оттуда и рисует волну,
  // пока голосовое грузится (fetch ссылки `blob:` CSP не пускает).
  const sendAudio = async (
    chatId: string,
    blob: Blob,
    meta?: { duration?: number; name?: string }
  ) => {
    const payload: MediaPayload = {
      kind: 'audio',
      blob,
      name: meta?.name || 'voice-message',
      duration: meta?.duration || 0,
    }
    await start(
      chatId,
      payload,
      draft(chatId, 'audio', mediaUrl(payload), {
        mimetype: blob.type || 'audio/webm',
        size: blob.size,
        // Как в событии Matrix — в миллисекундах.
        duration: meta?.duration ? Math.round(meta.duration * 1000) : 0,
      })
    )
  }

  /**
   * Фото: пузырь — сразу, с выбранным снимком на экране (он только у нас; на
   * сервер уходит подготовленный). Подготовка на телефоне занимает секунды, и
   * раньше до её конца в чате не было ничего — непонятно, выбралось ли фото и
   * грузится ли. Возвращает отправку (null — фото не отправить): фото одного
   * выбора уходят по очереди — у собеседника тот же порядок, а несколько
   * больших снимков не разжимаются в памяти разом, — но пузыри видны все.
   */
  const stageImage = (
    chatId: string,
    file: File | Blob,
    meta?: { name?: string }
  ): (() => Promise<void>) | null => {
    if (file.size > IMAGE_SIZE_LIMIT_BYTES) {
      console.error('[ChatStore] Image too large:', file.size, 'limit:', IMAGE_SIZE_LIMIT_BYTES)
      return null
    }
    const name = (file instanceof File ? file.name : undefined) || meta?.name || 'image'
    const id = makeTempId()
    const session = chatSession(ctx)
    const preview = URL.createObjectURL(file)
    pushOptimistic(messages, chatId, {
      ...draft(chatId, 'image', preview, { mimetype: file.type || 'image/jpeg', size: file.size }),
      id,
    })
    return async () => {
      // Без EXIF: зашифрованное фото собеседник всё равно откроет вместе с местом
      // съёмки. И не больше 2048 px: снимок с телефона каждый скачивал целиком.
      let photo: Blob
      let dims: Awaited<ReturnType<typeof extractImageDimensions>>
      try {
        photo = await prepareChatPhoto(file)
        dims = await extractImageDimensions(photo)
      } catch (e) {
        removeOptimistic(messages, chatId, id)
        revokeObjectUrlQuiet(preview)
        throw e
      }
      const message = find(chatId, id)
      revokeObjectUrlQuiet(preview)
      // Пузырь убрали, пока фото готовилось, — не отправляем.
      if (!message || !session.current()) return
      const payload: MediaPayload = { kind: 'image', blob: photo, name }
      message.url = mediaUrl(payload)
      message.info = {
        ...message.info,
        mimetype: photo.type || 'image/jpeg',
        size: photo.size,
        w: dims?.w,
        h: dims?.h,
      }
      outbox.hold(id, payload)
      await run(chatId, id, payload)
    }
  }

  const sendImage = async (chatId: string, file: File | Blob, meta?: { name?: string }) => {
    await stageImage(chatId, file, meta)?.()
  }

  const sendVideo = async (chatId: string, file: File | Blob, meta?: { name?: string }) => {
    if (file.size > FILE_SIZE_LIMIT_BYTES) throw new Error('Video too large')
    const name = (file instanceof File ? file.name : undefined) || meta?.name || 'video'
    const session = chatSession(ctx)
    const { duration, w, h, posterBlob } = await extractVideoMetadata(file)
    if (!session.current()) return
    const payload: MediaPayload = { kind: 'video', blob: file, name, duration, poster: posterBlob }
    await start(
      chatId,
      payload,
      draft(chatId, 'video', mediaUrl(payload), {
        mimetype: file.type || 'video/mp4',
        size: file.size,
        duration: duration ? Math.round(duration * 1000) : undefined,
        w: w || undefined,
        h: h || undefined,
        posterUrl: posterBlob ? URL.createObjectURL(posterBlob) : null,
      })
    )
  }

  const sendFile = async (
    chatId: string,
    file: File | Blob,
    meta?: { name?: string; directOnly?: boolean; expectedRecipient?: string }
  ) => {
    if (file.size > FILE_SIZE_LIMIT_BYTES) {
      console.error('[ChatStore] File too large:', file.size, 'limit:', FILE_SIZE_LIMIT_BYTES)
      return
    }
    const name = (file instanceof File ? file.name : undefined) || meta?.name || 'file'
    // Картинка файлом — оригинал без уменьшения, но тоже без места съёмки.
    // Тип пустой — файл из облака на Android: картинку узнаём по байтам.
    const session = chatSession(ctx)
    const blob =
      !file.type || file.type.startsWith('image/') ? await stripPhotoMetadata(file) : file
    if (!session.current()) return
    const payload: MediaPayload = {
      kind: 'file',
      blob,
      name,
      directOnly: meta?.directOnly,
      expectedRecipient: meta?.expectedRecipient,
    }
    await start(
      chatId,
      payload,
      draft(chatId, 'file', undefined, {
        mimetype: blob.type || 'application/octet-stream',
        size: blob.size,
        name,
      })
    )
  }

  /**
   * Повтор неотправленного вложения — того же сообщения, с тем же файлом.
   * false — повторять нечего: вложения нет (не текст и не из этого запуска).
   */
  const retryMedia = async (chatId: string, id: string): Promise<boolean> => {
    const message = find(chatId, id)
    const payload = outbox.payload(id)
    if (!message || message.status !== 'failed' || !payload) return false
    message.status = 'sending'
    message.info = { ...message.info, uploadProgress: 0 }
    await run(chatId, id, payload)
    return true
  }

  return { sendAudio, stageImage, sendImage, sendVideo, sendFile, retryMedia }
}

export type MediaSending = ReturnType<typeof useMediaSending>

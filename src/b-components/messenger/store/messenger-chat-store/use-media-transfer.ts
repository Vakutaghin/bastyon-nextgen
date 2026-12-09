// Скачивание и расшифровка входящих медиа (аудио/изображения/видео/файлы):
// разворачивает per-message ключ через pcrypto и отдаёт blob URL для рендера.

import { matrixService } from '../../services/matrix-service'
import { decryptAudioBlob, openWaveform } from '../../services/encryption-service'
import { decryptBytesWithSecret, sniffMimeFromBytes } from '../../services/media-decrypt'
import type { Message } from '../../types'
import type { ChatCrypto } from './use-chat-crypto'

import { localMediaBlob } from '../../services/local-media'

export function useMediaTransfer(chatCrypto: ChatCrypto) {
  const { pcryptoService, getOrderedMemberIds, collectPcryptoUsers } = chatCrypto

  /** Кэш расшифрованных blob-URL по eventId — чтобы не дешифровать одно и то же повторно. */
  const decryptedMediaUrls = new Map<string, string>()

  /**
   * Секрет вложения (ключ файла), развёрнутый pcrypto. Голосовому он нужен
   * дважды — волна при показе и звук по «Слушать», — разворачиваем один раз.
   */
  const fileSecrets = new Map<string, Promise<string | null>>()

  const fileSecret = (message: Message): Promise<string | null> => {
    const known = fileSecrets.get(message.id)
    if (known) return known
    const run = (async (): Promise<string | null> => {
      if (!pcryptoService.value || !message.info?.secrets) return null
      const room = matrixService.getRoom(message.chatId)
      if (!room) return null
      const memberIds = getOrderedMemberIds(room, message.timestamp)
      const users = await collectPcryptoUsers(memberIds)
      const fakeEvent = {
        sender: message.senderId,
        content: { info: { secrets: message.info.secrets } },
      }
      const secret = await pcryptoService.value.decryptEvent(fakeEvent, users)
      return secret ? secret.trim() : null
    })()
    fileSecrets.set(message.id, run)
    // Не развернулся (ключи ещё не пришли) — в следующий раз пробуем снова.
    void run.then(
      (secret) => {
        if (!secret) fileSecrets.delete(message.id)
      },
      () => fileSecrets.delete(message.id)
    )
    return run
  }

  const decryptAudioData = async (blob: Blob, message: Message): Promise<Blob | null> => {
    try {
      const secret = await fileSecret(message)
      if (!secret) return null
      return await decryptAudioBlob(blob, secret)
    } catch (e) {
      console.error('[ChatStore] Ошибка дешифрования аудио:', e)
      return null
    }
  }

  /** Волна голосового зашифрованного чата: без скачивания звука, по ключу файла. */
  const decryptVoiceWaveform = async (message: Message): Promise<number[] | null> => {
    const sealed = message.info?.waveformEncrypted
    if (typeof sealed !== 'string' || !sealed) return null
    try {
      const secret = await fileSecret(message)
      return secret ? await openWaveform(sealed, secret) : null
    } catch {
      return null
    }
  }

  const decryptMediaBlob = async (
    blob: Blob,
    message: Message,
    fallbackMime: string
  ): Promise<Blob | null> => {
    if (!message.info?.secrets) {
      return new Blob([await blob.arrayBuffer()], { type: blob.type || fallbackMime })
    }
    if (!pcryptoService.value) return null

    try {
      const room = matrixService.getRoom(message.chatId)
      if (!room) return null

      const memberIds = getOrderedMemberIds(room, message.timestamp)
      const users = await collectPcryptoUsers(memberIds)

      const fakeEvent = {
        sender: message.senderId,
        content: { info: { secrets: message.info.secrets } },
      }
      const decryptedSecretsStr = await pcryptoService.value.decryptEvent(fakeEvent, users)
      if (!decryptedSecretsStr) {
        console.error('[ChatStore] decryptMediaBlob: decryptEvent returned null')
        return null
      }

      const arrayBuffer = await blob.arrayBuffer()
      const decryptedBytes = await decryptBytesWithSecret(arrayBuffer, decryptedSecretsStr.trim())
      const mime = sniffMimeFromBytes(decryptedBytes) || fallbackMime
      return new Blob([decryptedBytes as unknown as BlobPart], { type: mime })
    } catch (e) {
      console.error('[ChatStore] decryptMediaBlob failed:', e)
      return null
    }
  }

  const attachmentBlob = async (
    message: Message,
    fallbackMime = 'application/octet-stream'
  ): Promise<Blob> => {
    if (!message.url) throw new Error('Missing attachment URL')
    const local = localMediaBlob(message.url)
    if (local) return local
    const response = await (
      await import('@/helpers/api/request')
    ).matrixFetch(message.info?.httpUrl || message.url, { mode: 'cors' })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const raw = await response.blob()
    const blob =
      message.type === 'audio' && message.info?.secrets
        ? await decryptAudioData(raw, message)
        : await decryptMediaBlob(raw, message, message.info?.mimetype || fallbackMime)
    if (!blob) throw new Error('Cannot decrypt attachment')
    return blob
  }

  /**
   * Скачивает и расшифровывает (если нужно) медиа по mxc/http url из message.url.
   * Возвращает blob URL (object URL), пригодный для <img src>/<video src>/download.
   * Кэширует результат в локальной Map по message.id.
   */
  const fetchAndDecryptMedia = async (
    message: Message,
    fallbackMime = 'application/octet-stream'
  ): Promise<string | null> => {
    if (!message.url) return null
    const cached = decryptedMediaUrls.get(message.id)
    if (cached) return cached

    try {
      const decrypted = await attachmentBlob(message, fallbackMime)
      const url = URL.createObjectURL(decrypted)
      decryptedMediaUrls.set(message.id, url)
      return url
    } catch (e) {
      console.error('[ChatStore] fetchAndDecryptMedia failed:', e)
      return null
    }
  }

  /**
   * Отзывает все blob-URL расшифрованного медиа. Раньше они жили до перезагрузки
   * страницы и после выхода из аккаунта: расшифрованная картинка оставалась
   * доступной по ссылке, а память не освобождалась (N19).
   */
  const revokeDecryptedMedia = (): void => {
    for (const url of decryptedMediaUrls.values()) {
      try {
        URL.revokeObjectURL(url)
      } catch {
        /* ignore */
      }
    }
    decryptedMediaUrls.clear()
    fileSecrets.clear()
  }

  return {
    decryptAudioData,
    decryptVoiceWaveform,
    decryptMediaBlob,
    attachmentBlob,
    fetchAndDecryptMedia,
    revokeDecryptedMedia,
  }
}

export type MediaTransfer = ReturnType<typeof useMediaTransfer>

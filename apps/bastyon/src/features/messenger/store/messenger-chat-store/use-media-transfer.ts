// Скачивание и расшифровка входящих медиа (аудио/изображения/видео/файлы):
// разворачивает per-message ключ через pcrypto и отдаёт blob URL для рендера.

import { authenticatedDownload, mediaUrlToMxc } from '../../services/matrix-service/mxc-resolver'
import { deadline } from '../../services/matrix-service/lifetime'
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
  const pending = new Map<string, Promise<string | null>>()
  const active = new Set<AbortController>()
  const refreshing = new Map<string, AbortController>()
  let generation = 0
  const cacheKey = (message: Message) =>
    JSON.stringify([message.chatId, message.id, message.url, message.info?.httpUrl])

  /**
   * Секрет вложения (ключ файла), развёрнутый pcrypto. Голосовому он нужен
   * дважды — волна при показе и звук по «Слушать», — разворачиваем один раз.
   */
  const fileSecrets = new Map<string, Promise<string | null>>()

  const fileSecret = (message: Message): Promise<string | null> => {
    const known = fileSecrets.get(message.id)
    if (known) return known
    const epoch = generation
    const run = (async (): Promise<string | null> => {
      if (!pcryptoService.value || !message.info?.secrets) return null
      const room = matrixService.getRoom(message.chatId)
      if (!room) return null
      const memberIds = getOrderedMemberIds(room, message.timestamp)
      const users = await collectPcryptoUsers(memberIds)
      if (epoch !== generation) return null
      const fakeEvent = {
        sender: message.senderId,
        content: { info: { secrets: message.info.secrets } },
      }
      const secret = await pcryptoService.value.decryptEvent(fakeEvent, users)
      return epoch === generation && secret ? secret.trim() : null
    })()
    fileSecrets.set(message.id, run)
    // Не развернулся (ключи ещё не пришли) — в следующий раз пробуем снова.
    void run.then(
      (secret) => {
        if (!secret && fileSecrets.get(message.id) === run) fileSecrets.delete(message.id)
      },
      () => {
        if (fileSecrets.get(message.id) === run) fileSecrets.delete(message.id)
      }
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
    const epoch = generation
    if (!message.info?.secrets) {
      return new Blob([await blob.arrayBuffer()], { type: blob.type || fallbackMime })
    }
    if (!pcryptoService.value) return null

    try {
      const room = matrixService.getRoom(message.chatId)
      if (!room) return null

      const memberIds = getOrderedMemberIds(room, message.timestamp)
      const users = await collectPcryptoUsers(memberIds)

      if (epoch !== generation) return null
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
    fallbackMime = 'application/octet-stream',
    cancel?: AbortSignal
  ): Promise<Blob> => {
    if (!message.url) throw new Error('Missing attachment URL')
    const local = localMediaBlob(message.url)
    if (local) return local
    const run = generation
    const { matrixFetch } = await import('@/helpers/api/request')
    const primary = message.info?.httpUrl || message.url
    const alternate =
      message.type === 'image' && message.url !== primary && /^https?:/.test(message.url)
        ? message.url
        : null
    async function download() {
      for (let attempt = 0; ; attempt++) {
        if (run !== generation) throw new Error('Session changed')
        if (cancel?.aborted) throw new DOMException('Cancelled', 'AbortError')
        const controller = new AbortController()
        active.add(controller)
        const job = deadline(controller.signal, cancel)
        let idle = 30000
        let retryable = true
        try {
          const address = attempt && alternate ? alternate : primary
          const request = (url: string, headers?: HeadersInit) =>
            job.wait(
              matrixFetch(
                url,
                {
                  mode: 'cors',
                  signal: job.signal,
                  ...(headers ? { headers, redirect: 'error' as const } : {}),
                },
                {
                  onRoute(route) {
                    idle = route === 'tor' ? 90000 : 30000
                    job.arm(idle)
                  },
                }
              )
            )
          let response = await request(address)
          if (
            [401, 403, 404].includes(response.status) &&
            run === generation &&
            !job.signal.aborted &&
            mediaUrlToMxc(address)
          ) {
            const fallback = authenticatedDownload(matrixService.getClient(), address)
            if (fallback) {
              void response.body?.cancel().catch(() => {})
              response = await request(fallback.url, fallback.headers)
            }
          }
          if (!response.ok) {
            retryable =
              response.status >= 500 ||
              response.status === 408 ||
              (attempt === 0 && !!alternate && response.status === 404)
            throw new Error('HTTP ' + response.status)
          }
          job.arm(idle)
          const reader = response.body?.getReader?.()
          let data: Blob
          if (reader) {
            const chunks: BlobPart[] = []
            try {
              for (;;) {
                const { value, done } = await job.wait(reader.read())
                if (done) break
                if (value.byteLength) {
                  chunks.push(value as BlobPart)
                  job.arm(idle)
                }
              }
            } catch (error) {
              void reader.cancel().catch(() => {})
              throw error
            }
            data = new Blob(chunks, { type: response.headers.get('content-type') ?? '' })
          } else data = await job.wait(response.blob())
          if (message.type === 'image' && (!data.size || data.type.startsWith('text/')))
            throw new Error('Invalid image response')
          return data
        } catch (error) {
          if (
            message.type !== 'image' ||
            attempt >= 2 ||
            !retryable ||
            controller.signal.aborted ||
            cancel?.aborted ||
            (!job.signal.aborted && (error as Error).name === 'AbortError')
          )
            throw error
        } finally {
          job.close()
          active.delete(controller)
        }
        await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)))
      }
    }
    const raw = await download()
    if (run !== generation) throw new Error('Session changed')
    const blob =
      message.type === 'audio' && message.info?.secrets
        ? await decryptAudioData(raw, message)
        : await decryptMediaBlob(raw, message, message.info?.mimetype || fallbackMime)
    if (run !== generation || cancel?.aborted) throw new Error('Session changed')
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
    fallbackMime = 'application/octet-stream',
    refresh = false
  ): Promise<string | null> => {
    if (!message.url) return null
    const key = cacheKey(message)
    const cached = decryptedMediaUrls.get(key)
    if (cached && !refresh) return cached
    const existing = pending.get(key)
    if (existing && !refresh) return existing
    refreshing.get(key)?.abort()
    const replacement = new AbortController()
    refreshing.set(key, replacement)
    const run = generation
    const task = attachmentBlob(message, fallbackMime, replacement.signal)
      .then((blob) => {
        if (run !== generation || replacement.signal.aborted) return null
        const url = URL.createObjectURL(blob)
        if (cached) URL.revokeObjectURL(cached)
        decryptedMediaUrls.set(key, url)
        return url
      })
      .catch(() => null)
    pending.set(key, task)
    try {
      return await task
    } finally {
      if (pending.get(key) === task) {
        pending.delete(key)
        refreshing.delete(key)
      }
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
    generation++
    for (const request of active) request.abort()
    active.clear()
    for (const request of refreshing.values()) request.abort()
    refreshing.clear()
    pending.clear()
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

import { openJson } from '../lib/archive-crypto'
import type { ChatArchiveRecord } from '@/db/types'
import { matrixService } from '../services/matrix-service'
import { resolveMediaUrl } from '../services/matrix-service/mxc-resolver'
import { isMeshTransport, type Message } from '../types'
import { ENCRYPTED_MESSAGE_PLACEHOLDER } from './consts'
import {
  mapMediaContent,
  mediaTypeOf,
  type MediaContent,
} from './messenger-chat-store/media-content'

/** Что лежит в записи шифротекстом: сообщение без чата, id и времени (они открыты). */
export type ArchivedMessage = Pick<
  Message,
  'senderId' | 'senderName' | 'text' | 'type' | 'url' | 'info' | 'rawContent' | 'encrypted'
> & { replyTo?: string; reactions?: Message['reactions']; editedAt?: number }

/** Записывать в копию можно только то, что дошло до сервера и прочиталось. */
export function isSavable(m: Message): boolean {
  return (
    m.id.startsWith('$') &&
    !m.deleted &&
    !isMeshTransport(m.transport) &&
    m.status !== 'failed' &&
    m.status !== 'sending' &&
    m.text !== ENCRYPTED_MESSAGE_PLACEHOLDER
  )
}

export function toArchived(m: Message): ArchivedMessage {
  const info = m.info ? { ...m.info } : undefined
  if (info) delete info.uploadProgress
  return {
    senderId: m.senderId,
    senderName: m.senderName,
    text: m.text,
    type: m.type,
    url: m.url,
    info,
    rawContent: m.rawContent,
    encrypted: m.encrypted,
    replyTo: m.replyTo?.id,
    reactions: m.reactions?.length ? m.reactions : undefined,
    editedAt: m.editedAt,
  }
}

function fromArchived(chatId: string, id: string, ts: number, a: ArchivedMessage): Message {
  const message: Message = {
    id,
    chatId,
    senderId: a.senderId,
    senderName: a.senderName,
    text: a.text,
    type: a.type,
    url: a.url,
    info: a.info,
    rawContent: a.rawContent ?? null,
    timestamp: ts,
    read: true,
    status: 'sent',
    encrypted: a.encrypted,
    ...(a.replyTo ? { replyTo: { id: a.replyTo } } : {}),
    ...(a.reactions ? { reactions: a.reactions } : {}),
    ...(a.editedAt ? { editedAt: a.editedAt } : {}),
  }
  // Ссылка на файл — через нынешний адрес сервера: он мог смениться.
  const client = matrixService.getClient()
  const media = mediaTypeOf((a.rawContent as { msgtype?: unknown } | null)?.msgtype)
  if (client && media && media === a.type && a.rawContent) {
    const mapped = mapMediaContent(a.rawContent as MediaContent, media, (url) =>
      resolveMediaUrl(client, url)
    )
    message.url = mapped.url ?? a.url
    message.info = mapped.info.secrets ? mapped.info : { ...mapped.info, ...pickSecrets(a.info) }
  }
  return message
}

/** Ключ файла, развёрнутый при первом показе, — из сохранённого info. */
function pickSecrets(info: Message['info']): Record<string, unknown> {
  return info?.secrets ? { secrets: info.secrets } : {}
}

export async function readRecords(
  records: ChatArchiveRecord[],
  key: CryptoKey | null
): Promise<Message[]> {
  if (!key) return []
  const out: Message[] = []
  for (const r of records) {
    const a = await openJson<ArchivedMessage>(key, r)
    if (a) out.push(fromArchived(r.chatId, r.id, r.ts, a))
  }
  return out
}

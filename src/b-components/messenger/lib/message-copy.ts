/**
 * Что сообщение кладёт в буфер обмена: «Копировать текст» в меню сообщения и
 * «Копировать» у выделенных (message-selection-bar).
 */

import type { Message } from '../types'
import { ENCRYPTED_MESSAGE_PLACEHOLDER } from '../store/consts'
import { plainMentions } from './mentions'

/** Подписи вложений на языке интерфейса. */
export interface CopyLabels {
  undecryptable: string
  image: string
  video: string
  audio: string
  file: string
}

/** Имя по адресу из кэша профилей — для «@имя» вместо адреса. */
export type NameOf = (address: string) => string | undefined

/**
 * Текст сообщения — то, что у него можно скопировать как текст. У вложений,
 * перевода и нерасшифрованного его нет: null. Упоминание — «@имя», а не адрес.
 */
export function messageText(m: Message, nameOf: NameOf): string | null {
  if ((m.type ?? 'text') !== 'text' || m.deleted) return null
  const text = m.text ?? ''
  if (!text.trim() || text === ENCRYPTED_MESSAGE_PLACEHOLDER) return null
  return plainMentions(text, nameOf)
}

/** Сообщение в списке выделенных: текст, а у вложений — что это (у файла — и имя). */
export function messageCopyBody(m: Message, labels: CopyLabels, nameOf: NameOf): string {
  if (m.text === ENCRYPTED_MESSAGE_PLACEHOLDER) return `[${labels.undecryptable}]`
  switch (m.type) {
    case 'image':
      return `[${labels.image}]`
    case 'video':
      return `[${labels.video}]`
    case 'audio':
      return `[${labels.audio}]`
    case 'file': {
      const name = typeof m.info?.name === 'string' ? m.info.name : ''
      return `[${labels.file}]${name ? ` ${name}` : ''}`
    }
    default:
      return plainMentions(m.text || '', nameOf)
  }
}

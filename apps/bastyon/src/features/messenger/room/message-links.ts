import { parseTransactionLink } from '@/helpers/common/deep-link'
import { MESSAGE_URL_PATTERN } from './link-pattern'
import { parseBasytonLink, toBasytonHttpsUrl } from '@/helpers/common/bastyon-link'
import { parseEntityLink } from '@/features/messenger/lib/entity-link'
import { findMentions } from '@/features/messenger/lib/mentions'
import { parseIpfsFileLink, parseIpfsNameLink } from '@/helpers/ipfs/ipfs-link'

/**
 * Убирает пустые строки в начале и в конце сообщения: другие клиенты
 * отправляют текст как есть, и под `white-space: pre-wrap` они раздувают
 * пузырь. Отступ первой непустой строки и переносы внутри текста остаются.
 * Хвост — без регулярки: `\n\s*$` на чужом тексте из тысяч переносов
 * работает за квадрат.
 */
export function trimBlankLines(text: string): string {
  const start = /^\s*\n/.exec(text)?.[0].length ?? 0
  const body = text.trimEnd().length
  const tailBreak = text.indexOf('\n', body)
  return text.slice(start, tailBreak === -1 ? text.length : tailBreak)
}

export type MessageSegment =
  | { kind: 'text'; text: string }
  | { kind: 'link'; url: string }
  | { kind: 'mention'; address: string; name: string }

/** Хвост предложения остаётся текстом. Парные скобки внутри адреса сохраняются. */
function linkAddress(token: string): string {
  let end = token.length
  while (end && /[.,;:!?)\]]/.test(token[end - 1]!)) end--
  if (end === token.length) return token
  const body = token.slice(0, end)
  let parentheses = (body.match(/\(/g)?.length ?? 0) - (body.match(/\)/g)?.length ?? 0)
  let brackets = (body.match(/\[/g)?.length ?? 0) - (body.match(/\]/g)?.length ?? 0)
  while (end < token.length) {
    if (token[end] === ')' && parentheses > 0) parentheses--
    else if (token[end] === ']' && brackets > 0) brackets--
    else break
    end++
  }
  return token.slice(0, end)
}

function appendText(segments: MessageSegment[], text: string): void {
  let at = 0
  for (const mention of findMentions(text)) {
    if (at < mention.start) segments.push({ kind: 'text', text: text.slice(at, mention.start) })
    segments.push({ kind: 'mention', address: mention.address, name: mention.name })
    at = mention.end
  }
  if (at < text.length) segments.push({ kind: 'text', text: text.slice(at) })
}

/** Текст и ссылки в исходном порядке. Упоминания распознаём только вне URL. */
export function formatMessageSegments(raw: string): MessageSegment[] {
  const text = trimBlankLines(raw)
  const segments: MessageSegment[] = []
  let at = 0
  for (const match of text.matchAll(MESSAGE_URL_PATTERN)) {
    const start = match.index!
    const url = linkAddress(match[0])
    appendText(segments, text.slice(at, start))
    segments.push({ kind: 'link', url })
    at = start + url.length
  }
  appendText(segments, text.slice(at))
  return segments
}

/** Вид карточки ссылки. Внешнее превью требует разрешения на сетевой запрос. */
export function messageLinkPreview(url: string, allowExternal: boolean) {
  const txid = parseTransactionLink(url)
  if (txid) return { kind: 'transaction', txid, automatic: allowExternal } as const
  const post = parseBasytonLink(url)
  if (post) return { kind: 'post', target: post } as const
  const entity = parseEntityLink(url)
  if (entity) return { kind: 'entity', target: entity } as const
  const file = parseIpfsFileLink(url)
  if (file) return { kind: 'ipfs', file } as const
  const name = parseIpfsNameLink(url)
  if (name) return { kind: 'ipns', name } as const
  if (allowExternal && /^https?:\/\//i.test(url)) {
    try {
      new URL(url)
      return { kind: 'external', url } as const
    } catch {
      return null
    }
  }
  return null
}

export function firstMessageLink(text: string): string | null {
  const match = text.matchAll(MESSAGE_URL_PATTERN).next().value
  return match ? shareableLink(linkAddress(match[0])) : null
}

/** Ссылка из текста или из `href` — в том виде, в каком её копировать. */
export function shareableLink(raw: string): string | null {
  if (!/^(?:https?|ftp|bastyon|pocketnet|ipfs|ipns):\/\//i.test(raw)) return null
  if (!raw.toLowerCase().startsWith('bastyon://')) return raw
  const target = parseBasytonLink(raw)
  return target ? toBasytonHttpsUrl(target) : raw
}

/**
 * Находит ближайшего прокручиваемого предка элемента.
 */
export function getScrollParent(el: HTMLElement | null): HTMLElement | null {
  let p = el?.parentElement ?? null
  while (p) {
    const ov = getComputedStyle(p).overflowY
    if ((ov === 'auto' || ov === 'scroll' || ov === 'overlay') && p.scrollHeight > p.clientHeight) {
      return p
    }
    p = p.parentElement
  }
  return null
}

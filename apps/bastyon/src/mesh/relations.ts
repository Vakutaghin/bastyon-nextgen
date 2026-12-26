import type { MeshAttachment, MeshMessageRecord } from '@/db/types'
import { utf8Length, truncateUtf8 } from './bytes'
import type { RnsCustom, RnsEvent } from './reticulum/rns-api'
import { MAX_TEXT_BYTES } from './meshtastic/constants'

export const LXMF_TEXT = 8000
export const LXMF_FILES = 900000
export const RELATION_KIND = 'bastyon.relation/1'
export type LxmfRelation = NonNullable<MeshMessageRecord['lxmfRelation']>
export const hashId = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-f0-9]{64}$/.test(id)
export function readRelation(custom: RnsCustom | null | undefined): LxmfRelation | undefined {
  if (
    !custom ||
    ![RELATION_KIND, 'bastyon.binding/1'].includes(custom.kind) ||
    utf8Length(custom.data) > 4096
  )
    return
  try {
    const r = JSON.parse(custom.data)?.relation
    if ((r?.kind === 'reply' || r?.kind === 'reaction') && hashId(r.target))
      return { kind: r.kind, target: r.target }
  } catch {
    return
  }
}

export function quotePreview(value: string) {
  const text = value.replace(/\s+/g, ' ').trim()
  return truncateUtf8(text, 96) + (utf8Length(text) > 96 ? '...' : '')
}

export function lxmfReply(m?: MeshMessageRecord): LxmfRelation | undefined {
  if (!m || !hashId(m.lxmfId) || !(m.mine || m.lxmfSignature === 'verified')) return
  const quote = quotePreview(m.text)
  return { kind: 'reply', target: m.lxmfId, ...(quote && { quote }) }
}

// Called only for verified messages. Never turn a caption, attachment or
// independent body into a hidden reaction, even if a legacy field says so.
export function lxmfContent(m: Extract<RnsEvent, { kind: 'message' }>): {
  content: string
  relation?: LxmfRelation
} {
  const f = m.fields
  const content = m.content
  const standalone = !m.title && !m.attachments?.length
  if (hashId(f?.replyTo)) {
    const quote = typeof f.quote === 'string' ? quotePreview(f.quote) : ''
    return { content, relation: { kind: 'reply', target: f.replyTo, ...(quote && { quote }) } }
  }
  if (hashId(f?.commentFor)) return { content, relation: { kind: 'comment', target: f.commentFor } }
  if (hashId(f?.continuationOf))
    return { content, relation: { kind: 'continuation', target: f.continuationOf } }
  if (
    hashId(f?.reactionTo) &&
    typeof f.reaction === 'string' &&
    f.reaction.trim() &&
    utf8Length(f.reaction) <= 256
  ) {
    if (standalone && (!content || content === f.reaction))
      return { content: f.reaction, relation: { kind: 'reaction', target: f.reactionTo } }
    return { content }
  }
  const relation = readRelation(m.custom)
  if (
    relation?.kind === 'reaction' &&
    (!standalone || !content.trim() || utf8Length(content) > 256)
  )
    return { content }
  return { content, relation }
}

export function writeRelation(relation?: LxmfRelation, binding?: RnsCustom): RnsCustom | undefined {
  if (!relation) return binding
  return {
    kind: binding?.kind ?? RELATION_KIND,
    data: JSON.stringify({ ...(binding ? JSON.parse(binding.data) : {}), relation }),
  }
}

// Проверяем двоичный LXMF, base64 используется только на границе WebView.
// Резерв на заголовок, подпись, stamp и MessagePack. Поля 0xFB/FC могут
// добавиться непосредственно перед отправкой, поэтому резервируем их максимум.
export function fitsLxmf(text: string, files: MeshAttachment[], custom?: RnsCustom) {
  if (custom && (utf8Length(custom.data) > 4096 || utf8Length(custom.kind) > 64)) return false
  let data = 0
  // Reserve the second copy of a hash and up to 256 bytes of reaction/quote.
  let total = 512 + 320 + 4096 + 64 + utf8Length(text)
  for (const a of files) {
    data += a.data.length
    total += 32 + utf8Length(a.name) + utf8Length(a.mime) + a.data.length
  }
  return data <= LXMF_FILES && total <= 1000000
}

// fixed32 reply_id + тег, для реакции еще fixed32 emoji + тег.
export function mtLimit(reply: boolean, reaction = false) {
  return MAX_TEXT_BYTES - (reply ? 5 : 0) - (reaction ? 5 : 0)
}

export function meshTarget(list: MeshMessageRecord[] | undefined, id: string) {
  const key = id.replace(/#\d+$/, '')
  return list?.find((m) => m.id === key)
}

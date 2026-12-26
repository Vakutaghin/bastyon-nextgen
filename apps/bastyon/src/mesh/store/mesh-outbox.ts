import { useRrcStore } from './rrc-store'
import type { Ref } from 'vue'
import type { MeshAttachment, MeshMessageRecord, MeshDialogRecord } from '@/db/types'
import { useAuthStore } from '@/blockchain'
import { unknownDelivery } from './mesh-delivery'
import { meshAPI } from '@/db/apis/mesh-api'
import { hasRadioCollision, parseMeshDialogId } from '../ids'
import { rnsPaper } from '../reticulum/rns-api'
import { fitsLxmf, lxmfReply, hashId, meshTarget, mtLimit, LXMF_TEXT } from '../relations'
import { peerBlocked } from './meshtastic-trust'
import { meshTransmission, errorCode } from './mesh-transmission'
import { newId, attachmentsLabel } from './mesh-records'
import { MAX_TEXT_LEN } from '../meshcore/constants'
import { MAX_TEXT_BYTES as MT_MAX_TEXT_BYTES } from '../meshtastic/constants'
import { utf8Length } from '../bytes'
import { splitForMesh } from '../text'
import { useMeshConnectionStore } from './mesh-connection-store'
import { useMeshtasticConnectionStore } from './meshtastic-connection-store'
import { useMeshRoutesStore } from './mesh-routes-store'
import { useReticulumStore } from './reticulum-store'
/**
 * Текст одного сообщения LXMF. Короткое уходит одним пакетом, длинное —
 * через Link частями (Resource), так что предел — разумный, а не эфирный.
 */
const LXMF_MAX_TEXT_BYTES = LXMF_TEXT
export type MeshSendError =
  | 'not_connected'
  | 'too_long'
  | 'empty'
  | 'no_dialog'
  | 'too_large'
  | 'not_supported'

export function meshOutbox({
  account,
  messages,
  find,
  ensureLoaded,
  openDialog,
  saveDialog,
}: {
  account: Ref<string | null>
  messages: Record<string, MeshMessageRecord[]>
  find: (id: string) => MeshDialogRecord | undefined
  ensureLoaded: () => Promise<void>
  openDialog: (id: string) => Promise<void>
  saveDialog: (d: MeshDialogRecord) => Promise<void>
}) {
  const { update, enqueue, updateLxmfState, interruptLxmf, resetTransmission } =
    meshTransmission(stillAllowed)
  // Reserve the timestamp while IndexedDB is writing a concurrent send.
  const writing = new Set<MeshMessageRecord>()
  function nextTimestamp(id: string, text: string, now: number) {
    let ts = Math.floor(now / 1000)
    for (const list of [messages[id] ?? [], writing]) {
      for (const old of list) {
        if (old.dialogId === id && old.account === account.value && old.mine && old.text === text)
          ts = Math.max(ts, old.senderTs + 1)
      }
    }
    return ts
  }
  /** Предел текста одного сообщения в байтах UTF-8. */
  function textLimit(dialogId: string): number {
    const parsed = parseMeshDialogId(dialogId)
    if (parsed?.network === 'rrc') return 200
    if (parsed?.network === 'lxmf') return LXMF_MAX_TEXT_BYTES
    if (parsed?.network === 'meshtastic') return MT_MAX_TEXT_BYTES
    // Комната пересылает пост с 4 байтами ключа автора — они съедают место.
    if (parsed?.kind === 'room') return MAX_TEXT_LEN - 4
    if (parsed?.kind !== 'channel') return MAX_TEXT_LEN
    const conn = useMeshConnectionStore()
    // Радио MeshCore допишет «имя: » перед текстом.
    const name = conn.self?.name ?? ''
    return Math.max(0, MAX_TEXT_LEN - new TextEncoder().encode(`${name}: `).length)
  }

  /** Отправить в этот диалог можно прямо сейчас: подключено то самое радио. */
  function canSend(dialogId: string): boolean {
    const d = find(dialogId)
    if (!d || d.unverified || peerBlocked(d)) return false
    const owner = d.id.split(':owner:')[1]
    if (owner && contactOf(d) !== owner) return false
    if (d.network === 'meshtastic') {
      const conn = useMeshtasticConnectionStore()
      return conn.status === 'connected' && conn.selfKey === d.selfKey && !conn.regionUnset
    }
    if (d.network === 'rrc') return useRrcStore().joined(d.id)
    if (d.network === 'lxmf') {
      const rns = useReticulumStore()
      return (
        !!d.peerKey &&
        !useMeshRoutesStore().blockedDest(d.peerKey) &&
        rns.status === 'running' &&
        rns.address?.toLowerCase() === d.selfKey
      )
    }
    const conn = useMeshConnectionStore()
    if (d.peerKey && hasRadioCollision(conn.contacts, d.peerKey)) return false
    return conn.status === 'connected' && conn.selfKey === d.selfKey
  }

  function contactOf(d: MeshDialogRecord) {
    return d.network !== 'rrc' && d.kind === 'direct' && d.peerKey
      ? (useMeshRoutesStore().contactForDest(d.peerKey, d.network) ?? undefined)
      : undefined
  }
  function routeOf(d: MeshDialogRecord) {
    const routedContact = contactOf(d)
    const routeSignature =
      routedContact && d.network !== 'rrc'
        ? useMeshRoutesStore().routeFor(routedContact, d.network)?.binding.sig
        : undefined
    return { routedContact, routeSignature }
  }
  function sameRoute(
    d: MeshDialogRecord,
    route: Pick<MeshMessageRecord, 'routedContact' | 'routeSignature'>
  ) {
    const current = routeOf(d)
    return (
      current.routedContact === route.routedContact &&
      current.routeSignature === route.routeSignature
    )
  }
  function stillAllowed(d: MeshDialogRecord, m: MeshMessageRecord) {
    return (
      messages[d.id]?.includes(m) === true &&
      find(d.id) === d &&
      useAuthStore().address === m.account &&
      canSend(d.id) &&
      sameRoute(d, m)
    )
  }
  /**
   * Нативный ответ требует id пакета Meshtastic или хеша LXMF в этом же диалоге.
   */
  async function send(
    dialogId: string,
    text: string,
    opts: { replyTo?: string } = {}
  ): Promise<{ ok: true } | { ok: false; error: MeshSendError }> {
    const before = find(dialogId)
    const original = before && routeOf(before)
    await ensureLoaded()
    if (before && original && (before !== find(dialogId) || !sameRoute(before, original)))
      return { ok: false, error: 'not_connected' }
    const dialog = find(dialogId)
    if (!dialog || !account.value) return { ok: false, error: 'no_dialog' }
    if (!canSend(dialogId)) return { ok: false, error: 'not_connected' }
    // Keep room keys and moderation commands out of message history.
    if (
      dialog.network === 'rrc' &&
      text.trimStart().startsWith('/') &&
      !text.trimStart().startsWith('/me ')
    )
      return { ok: false, error: 'not_supported' }
    const route = routeOf(dialog)
    const parts = splitForMesh(
      text,
      dialog.network === 'meshtastic' ? mtLimit(!!opts.replyTo) : textLimit(dialogId)
    )
    if (parts === null) return { ok: false, error: 'too_long' }
    if (parts.length === 0) return { ok: false, error: 'empty' }
    if (!messages[dialogId]) await openDialog(dialogId)
    if (find(dialogId) !== dialog || !canSend(dialogId))
      return { ok: false, error: 'not_connected' }
    const target = opts.replyTo ? meshTarget(messages[dialogId], opts.replyTo) : undefined
    const replyToPacket = dialog.network === 'meshtastic' ? target?.packetId : undefined
    const relation = dialog.network === 'lxmf' ? lxmfReply(target) : undefined
    if (opts.replyTo && !replyToPacket && !relation) return { ok: false, error: 'not_supported' }
    if (!sameRoute(dialog, route)) return { ok: false, error: 'not_connected' }
    for (const [i, part] of parts.entries()) {
      const now = Date.now()
      const id = newId(dialogId)
      const record: MeshMessageRecord = {
        id,
        dialogId,
        account: account.value,
        dedupKey: id,
        ts: now,
        senderTs:
          dialog.network === 'meshcore'
            ? nextTimestamp(dialogId, part, now)
            : Math.floor(now / 1000),
        mine: true,
        senderId: 'me',
        senderName: null,
        text: part,
        status: 'sending',
        // Ответом помечается первая часть — с неё начинается сообщение.
        ...route,
        lxmfRelation: i === 0 ? relation : undefined,
        replyToPacket: i === 0 ? replyToPacket : undefined,
      }
      if (dialog.network === 'meshcore') writing.add(record)
      try {
        await meshAPI.addMessage(record)
      } finally {
        writing.delete(record)
      }
      if (find(dialogId) !== dialog) return { ok: false, error: 'no_dialog' }
      messages[dialogId]!.push(record)
      const live = messages[dialogId]![messages[dialogId]!.length - 1]!
      dialog.lastTs = now
      dialog.lastText = part
      dialog.lastMine = true
      enqueue(dialog, live)
    }
    await saveDialog(dialog)
    return { ok: true }
  }

  /**
   * Отправить вложения (картинки уже уменьшены) с подписью — только LXMF: у
   * радио-сетей на это нет места в пакете.
   */
  async function sendAttachments(
    dialogId: string,
    attachments: MeshAttachment[],
    caption = '',
    replyTo?: string
  ): Promise<{ ok: true } | { ok: false; error: MeshSendError }> {
    const before = find(dialogId)
    const original = before && routeOf(before)
    await ensureLoaded()
    if (before && original && (before !== find(dialogId) || !sameRoute(before, original)))
      return { ok: false, error: 'not_connected' }
    const dialog = find(dialogId)
    if (!dialog || !account.value) return { ok: false, error: 'no_dialog' }
    if (dialog.network !== 'lxmf') return { ok: false, error: 'not_supported' }
    if (!canSend(dialogId)) return { ok: false, error: 'not_connected' }
    if (attachments.length === 0) return { ok: false, error: 'empty' }
    const route = routeOf(dialog)
    if (!fitsLxmf(caption, attachments)) return { ok: false, error: 'too_large' }
    if (new TextEncoder().encode(caption).length > LXMF_MAX_TEXT_BYTES) {
      return { ok: false, error: 'too_long' }
    }
    if (!messages[dialogId]) await openDialog(dialogId)
    if (find(dialogId) !== dialog || !canSend(dialogId) || !sameRoute(dialog, route))
      return { ok: false, error: 'not_connected' }
    const relation = replyTo ? lxmfReply(meshTarget(messages[dialogId], replyTo)) : undefined
    if (replyTo && !relation) return { ok: false, error: 'not_supported' }
    const now = Date.now()
    const id = newId(dialogId)
    const record: MeshMessageRecord = {
      id,
      dialogId,
      account: account.value,
      dedupKey: id,
      ts: now,
      senderTs: Math.floor(now / 1000),
      mine: true,
      senderId: 'me',
      senderName: null,
      ...route,
      lxmfRelation: relation,
      text: caption,
      status: 'sending',
      attachments,
    }
    await meshAPI.addMessage(record)
    if (find(dialogId) !== dialog) return { ok: false, error: 'no_dialog' }
    messages[dialogId]!.push(record)
    const live = messages[dialogId]![messages[dialogId]!.length - 1]!
    dialog.lastTs = now
    dialog.lastText = caption || attachmentsLabel(attachments)
    dialog.lastMine = true
    enqueue(dialog, live)
    await saveDialog(dialog)
    return { ok: true }
  }

  /**
   * Бумажное сообщение LXMF: узел шифрует текст собеседнику и отдаёт ссылку
   * `lxm://` — её передают как угодно (QR, текст). В чате оно остаётся своим
   * сообщением. Возвращает ссылку.
   */
  async function sendPaper(
    dialogId: string,
    text: string
  ): Promise<{ ok: true; uri: string } | { ok: false; error: MeshSendError | string }> {
    await ensureLoaded()
    const dialog = find(dialogId)
    const body = text.trim()
    if (!dialog || !account.value || !dialog.peerKey) return { ok: false, error: 'no_dialog' }
    if (dialog.network !== 'lxmf') return { ok: false, error: 'not_supported' }
    if (!canSend(dialogId)) return { ok: false, error: 'not_connected' }
    if (!body) return { ok: false, error: 'empty' }
    let uri: string
    try {
      uri = (await rnsPaper(dialog.peerKey, body)).uri
    } catch (e) {
      return { ok: false, error: errorCode(e) }
    }
    if (!messages[dialogId]) await openDialog(dialogId)
    if (find(dialogId) !== dialog) return { ok: false, error: 'no_dialog' }
    const now = Date.now()
    const id = newId(dialogId)
    const record: MeshMessageRecord = {
      id,
      dialogId,
      account: account.value,
      dedupKey: id,
      ts: now,
      senderTs: Math.floor(now / 1000),
      mine: true,
      senderId: 'me',
      senderName: null,
      text: body,
      status: 'sent',
    }
    await meshAPI.addMessage(record)
    messages[dialogId]!.push(record)
    dialog.lastTs = now
    dialog.lastText = body
    dialog.lastMine = true
    await saveDialog(dialog)
    return { ok: true, uri }
  }

  /**
   * Реакция эмодзи на сообщение (Meshtastic: текст-эмодзи со ссылкой на пакет,
   * как в официальных приложениях). Своя реакция видна сразу.
   */
  async function react(dialogId: string, messageId: string, emoji: string): Promise<boolean> {
    const before = find(dialogId)
    const original = before && routeOf(before)
    await ensureLoaded()
    if (before && original && (before !== find(dialogId) || !sameRoute(before, original)))
      return false
    const dialog = find(dialogId)
    const target = meshTarget(messages[dialogId], messageId)
    if (
      !dialog ||
      !target ||
      !account.value ||
      !canSend(dialogId) ||
      !emoji.trim() ||
      utf8Length(emoji) > mtLimit(true, true)
    )
      return false
    if (
      dialog.network === 'meshtastic'
        ? !target.packetId
        : dialog.network !== 'lxmf' || !lxmfReply(target)
    )
      return false
    const now = Date.now()
    const id = newId(dialogId)
    const record: MeshMessageRecord = {
      id,
      dialogId,
      account: account.value,
      dedupKey: id,
      ts: now,
      senderTs: Math.floor(now / 1000),
      mine: true,
      senderId: 'me',
      senderName: null,
      text: emoji,
      status: 'sending',
      reactionTo: target.packetId,
      ...routeOf(dialog),
      lxmfRelation: hashId(target.lxmfId) ? { kind: 'reaction', target: target.lxmfId } : undefined,
    }
    await meshAPI.addMessage(record)
    if (find(dialogId) !== dialog) return false
    messages[dialogId]!.push(record)
    enqueue(dialog, messages[dialogId]![messages[dialogId]!.length - 1]!)
    return true
  }

  const confirming = new WeakSet<MeshMessageRecord>()
  async function retry(
    dialogId: string,
    messageId: string,
    confirmDuplicate?: () => Promise<boolean>,
    onBlocked?: () => void
  ): Promise<boolean> {
    const dialog = find(dialogId)
    // Вложение показано своим сообщением «<запись>#<номер>» — повторяется запись.
    const recordId = messageId.replace(/#\d+$/, '')
    const record = messages[dialogId]?.find((m) => m.id === recordId)
    if (!dialog || !record || !record.mine || record.status !== 'failed') return false
    const available = () => {
      if (stillAllowed(dialog, record)) return true
      if (find(dialogId) === dialog && useAuthStore().address === record.account) onBlocked?.()
      return false
    }
    if (confirming.has(record) || !available()) return false
    const uncertain = unknownDelivery(record)
    if (uncertain) {
      if (!confirmDuplicate) return false
      confirming.add(record)
      try {
        if (!(await confirmDuplicate())) return false
      } finally {
        confirming.delete(record)
      }
      // The ACK, withdrawal, or account switch may have arrived with the prompt open.
      if (record.status !== 'failed' || !available()) return false
    }
    const limit =
      dialog.network === 'meshtastic'
        ? mtLimit(!!(record.replyToPacket || record.reactionTo), !!record.reactionTo)
        : textLimit(dialogId)
    if (
      utf8Length(record.text) > limit ||
      (dialog.network === 'lxmf' && !fitsLxmf(record.text, record.attachments ?? []))
    )
      return false
    update(record, {
      status: 'sending',
      error: uncertain ? 'delivery_unknown' : undefined,
      relayed: undefined,
    })
    enqueue(dialog, record)
    return true
  }

  return {
    send,
    sendAttachments,
    sendPaper,
    react,
    retry,
    canSend,
    textLimit,
    updateLxmfState,
    interruptLxmf,
    resetTransmission,
  }
}

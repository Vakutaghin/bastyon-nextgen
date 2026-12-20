import type { MeshMessageRecord, MeshDialogRecord } from '@/db/types'
import { notifyMessage } from '@/composables/use-browser-notifications'
import { playSound } from '@/services/app-sounds'
import { useMessengerUiStore } from '@/features/messenger/store/messenger-ui-store'
import { isAppHidden } from '@/helpers/common/app-foreground'
import { showRadioNotification } from '../radio/platform'
import { useMeshRoutesStore } from './mesh-routes-store'
import { meshSenderId } from '../ids'
import { attachmentsLabel, newId } from './mesh-records'
import { hashId } from '../relations'
import type { MeshAttachment } from '@/db/types'
import { nodeKey, type MeshNetwork } from '../ids'
import type { SessionMessage } from '../meshcore/session'
import type { MtIncoming } from '../meshtastic/session'
import type { RnsEvent } from '../reticulum/rns-api'
import { lxmfSignature } from '../reticulum/signature'
import { fromBase64 } from '../bytes'
import { readRelation, type LxmfRelation } from '../relations'
import { shortKey, type ChannelKind } from './mesh-records'

/** Входящее сообщение любой сети — в том виде, в каком его пишет стор. */
export interface Incoming {
  network: MeshNetwork
  selfKey: string
  kind: 'direct' | 'channel' | 'room'
  /** ЛС и комната: собеседник (MeshCore — префикс ключа, Meshtastic — номер узла hex). */
  peerKey?: string
  /** ЛС: полный ключ собеседника, если известен (MeshCore). */
  peerFullKey?: string | null
  /** ЛС Meshtastic: открытый ключ собеседника — запомнить в диалоге. */
  peerPublicKey?: string | null
  channel?: { id: string; name: string; kind: ChannelKind }
  senderKey: string | null
  senderName: string | null
  /** Имя диалога, если его ещё нет. */
  dialogName: string
  senderTs: number
  text: string
  /** Уникальность сообщения в диалоге (повторы от радио — те же). */
  uniq: string
  hops: number | null
  snr: number | null
  packetId?: number
  replyToPacket?: number
  reactionTo?: number
  pki?: boolean
  lxmfRelation?: LxmfRelation
  receipt?: string
  lxmfSignature?: 'verified' | 'unknown'
  attachments?: MeshAttachment[]
}

export function meshReceive(ingest: (msg: Incoming) => Promise<void>) {
  /** Сообщение от радио MeshCore. */
  async function receive(m: SessionMessage, selfKey: string): Promise<void> {
    if (m.kind === 'direct' && m.room) {
      // Пост комнаты: диалог — комната, отправитель — автор (4 байта ключа).
      const author = m.authorPrefix
      await ingest({
        network: 'meshcore',
        selfKey,
        kind: 'room',
        peerKey: m.peerPrefix,
        peerFullKey: m.peerKey,
        senderKey: author,
        senderName: author ? m.senderName : m.peerName,
        dialogName: m.peerName || shortKey(m.peerPrefix),
        senderTs: m.senderTimestamp,
        text: m.text,
        uniq: `${author ?? m.peerPrefix}|${m.senderTimestamp}|${m.text}`,
        hops: m.hops,
        snr: m.snr,
      })
      return
    }
    const senderKey = m.kind === 'direct' ? m.peerPrefix : null
    await ingest({
      network: 'meshcore',
      selfKey,
      kind: m.kind,
      peerKey: m.kind === 'direct' ? m.peerPrefix : undefined,
      peerFullKey: m.kind === 'direct' ? m.peerKey : undefined,
      channel: m.kind === 'channel' ? m.channel : undefined,
      senderKey,
      senderName: m.senderName,
      dialogName: m.kind === 'direct' ? m.senderName || shortKey(m.peerPrefix) : m.channel.name,
      senderTs: m.senderTimestamp,
      text: m.text,
      // Радио повторяет ЛС, пока нет ACK: отправитель, его время и текст — те же.
      uniq: `${senderKey ?? m.senderName ?? '?'}|${m.senderTimestamp}|${m.text}`,
      hops: m.hops,
      snr: m.snr,
    })
  }

  /** Сообщение от радио Meshtastic. */
  async function receiveMeshtastic(m: MtIncoming, selfNum: number): Promise<void> {
    const peer = nodeKey(m.from)
    await ingest({
      network: 'meshtastic',
      selfKey: nodeKey(selfNum),
      kind: m.kind,
      peerKey: m.kind === 'direct' ? peer : undefined,
      channel: m.kind === 'channel' ? m.channel : undefined,
      senderKey: peer,
      senderName: m.fromName,
      dialogName: m.kind === 'direct' ? m.fromName || `!${peer}` : m.channel.name,
      senderTs: m.rxTime,
      text: m.text,
      // У пакета Meshtastic id уникален для отправителя.
      uniq: `${peer}|${m.packetId}`,
      hops: m.hops,
      snr: m.snr,
      packetId: m.packetId,
      replyToPacket: !m.reaction && m.replyId ? m.replyId : undefined,
      reactionTo: m.reaction && m.replyId ? m.replyId : undefined,
      pki: m.kind === 'direct' ? m.pki : undefined,
      peerPublicKey: m.kind === 'direct' ? m.fromKey : undefined,
    })
  }

  /** Сообщение LXMF (Reticulum). */
  async function receiveLxmf(
    m: Extract<RnsEvent, { kind: 'message' }>,
    self: string,
    fromName: string | null
  ): Promise<void> {
    const signature = lxmfSignature(m)
    if (signature === 'invalid') return
    const text = m.title && m.content ? `${m.title}\n${m.content}` : m.content || m.title
    const attachments: MeshAttachment[] = (m.attachments ?? []).map((a) => ({
      kind: a.kind,
      name: a.name,
      mime: a.mime,
      data: fromBase64(a.data),
    }))
    if (!text && attachments.length === 0) return
    await ingest({
      network: 'lxmf',
      selfKey: self,
      kind: 'direct',
      peerKey: m.from,
      peerFullKey: m.from,
      senderKey: m.from,
      receipt: m.receipt,
      lxmfSignature: signature,
      lxmfRelation: signature === 'verified' ? readRelation(m.custom) : undefined,
      senderName: signature === 'unknown' ? null : fromName,
      dialogName: signature === 'unknown' ? shortKey(m.from) : fromName || shortKey(m.from),
      senderTs: Math.floor(m.timestamp),
      text,
      // id сообщения LXMF — хэш содержимого: повтор через другой путь тот же.
      uniq: m.id,
      hops: null,
      snr: null,
      attachments: attachments.length > 0 ? attachments : undefined,
    })
  }

  return { receive, receiveLxmf, receiveMeshtastic }
}

export function incomingRecord(
  dialog: MeshDialogRecord,
  m: Incoming,
  dedupKey: string
): MeshMessageRecord {
  const owner = dialog.account
  const senderName = dialog.unverified
    ? null
    : m.kind === 'direct'
      ? m.senderName || dialog.name
      : m.senderName
  return {
    id: newId(dialog.id),
    dialogId: dialog.id,
    account: owner,
    dedupKey,
    ts: Date.now(),
    senderTs: m.senderTs,
    mine: false,
    senderId: meshSenderId(m.network, { key: m.senderKey, name: m.senderName }),
    senderName,
    text: m.text,
    status: 'received',
    hops: m.hops,
    snr: m.snr,
    packetId: m.packetId,
    replyToPacket: m.replyToPacket,
    reactionTo: dialog.unverified ? undefined : m.reactionTo,
    pki: m.pki,
    lxmfSignature: m.lxmfSignature,
    lxmfId: m.lxmfSignature === 'verified' && hashId(m.uniq) ? m.uniq : undefined,
    lxmfRelation: m.lxmfRelation,
    attachments: m.attachments,
  }
}
export function incomingPreview(dialog: MeshDialogRecord, record: MeshMessageRecord) {
  if (record.reactionTo !== undefined || record.lxmfRelation?.kind === 'reaction') return
  const shown = record.text || attachmentsLabel(record.attachments)
  const lastText =
    dialog.kind !== 'direct' && record.senderName ? `${record.senderName}: ${shown}` : shown
  return { lastText, lastTs: record.ts, lastMine: false }
}

export function notifyIncoming(dialog: MeshDialogRecord, record: MeshMessageRecord) {
  const shown = record.text || attachmentsLabel(record.attachments)
  const owner = dialog.account
  const ui = useMessengerUiStore()
  if (!ui.isChatOnScreen(dialog.id)) {
    if (
      dialog.unverified ||
      ui.isMeshMuted(
        dialog.id,
        dialog.id.split(':owner:')[1] ??
          (dialog.peerKey && useMeshRoutesStore().contactForDest(dialog.peerKey, dialog.network)),
        owner
      )
    )
      return
    // На Android — системное уведомление (Web Notification в WebView нет).
    const title = record.senderName || dialog.name
    const native = showRadioNotification(title, shown)
    if (!native || !isAppHidden()) playSound('message')
    if (!native) notifyMessage(title, shown)
  }
}

import { useReticulumStore } from './reticulum-store'
import { codecInfo } from '../codec2/frames'
import { useRrcStore } from './rrc-store'
import type { MeshDialogRecord, MeshMessageRecord, MeshMessageStatus } from '@/db/types'
import { unknownDelivery } from './mesh-delivery'
import { meshAPI } from '@/db/apis/mesh-api'
import { parseMeshDialogId, nodeNumOf } from '../ids'
import { toBase64 } from '../bytes'
import { rnsSend } from '../reticulum/rns-api'
import { fitsLxmf, writeRelation } from '../relations'
import { useMeshConnectionStore } from './mesh-connection-store'
import { useMeshtasticConnectionStore } from './meshtastic-connection-store'
import { useMeshRoutesStore } from './mesh-routes-store'

export function meshTransmission(
  stillAllowed: (dialog: MeshDialogRecord, record: MeshMessageRecord) => boolean
) {
  const sendChains = new Map<string, Promise<void>>()
  /** Судьба своего сообщения LXMF — по его id. */
  const lxmfRecords = new Map<string, MeshMessageRecord>()

  let generation = 0
  const accepting = new Map<MeshMessageRecord, () => void>()
  const early = new Map<
    string,
    { state: 'sending' | 'sent' | 'delivered' | 'failed'; reason?: string }
  >()
  const deadlines = new Map<string, ReturnType<typeof setTimeout>>()
  function interruptLxmf() {
    generation++
    for (const cancel of accepting.values()) cancel()
    for (const record of [...accepting.keys(), ...lxmfRecords.values()]) {
      if (record.status === 'sending')
        update(record, { status: 'failed', error: 'delivery_unknown' })
    }
    accepting.clear()
    lxmfRecords.clear()
    early.clear()
    deadlines.forEach((timer) => clearTimeout(timer))
    deadlines.clear()
  }

  function forgetLxmf(id: string) {
    clearTimeout(deadlines.get(id))
    deadlines.delete(id)
    lxmfRecords.delete(id)
  }

  function updateLxmfState(
    id: string,
    state: 'sending' | 'sent' | 'delivered' | 'failed',
    reason?: string
  ): void {
    const record = lxmfRecords.get(id)
    if (!record) {
      if (
        accepting.size &&
        early.size < 128 &&
        !['failed', 'delivered'].includes(early.get(id)?.state ?? '')
      )
        early.set(id, { state, reason })
      return
    }
    // During the grace period only an actual receipt can settle an expired send.
    if (record.status === 'failed' && state !== 'delivered') return
    if (state !== 'sending') {
      clearTimeout(deadlines.get(id))
      deadlines.delete(id)
    }
    if (state === 'sending' && record.status === 'sent') return
    // Поздний «ушло» не отменяет «доставлено».
    if (record.status === 'delivered') return
    update(record, {
      status: state,
      error: state === 'failed' ? reason || 'send_failed' : undefined,
    })
    if (state === 'failed' && reason === 'delivery_unknown') {
      deadlines.set(
        id,
        setTimeout(() => forgetLxmf(id), 10 * 60_000)
      )
    } else if (state === 'delivered' || state === 'failed') forgetLxmf(id)
  }

  function update(record: MeshMessageRecord, patch: Partial<MeshMessageRecord>): void {
    // A definite refusal of a retry cannot rule out delivery of the original.
    const uncertain =
      patch.status === 'failed' && unknownDelivery({ status: patch.status, error: patch.error })
    if (
      uncertain ||
      (record.error === 'delivery_unknown' && patch.status && patch.status !== 'delivered')
    )
      patch.error = 'delivery_unknown'
    Object.assign(record, patch)
    void meshAPI.updateMessage(record.id, patch)
  }

  let radioAttempts = new WeakMap<MeshMessageRecord, symbol>()
  function enqueue(dialog: MeshDialogRecord, record: MeshMessageRecord): void {
    if (record.lxmfId && lxmfRecords.get(record.lxmfId) === record) forgetLxmf(record.lxmfId)
    // Ignore callbacks of a previous attempt as soon as the retry is queued.
    radioAttempts.delete(record)
    const prev = sendChains.get(dialog.id) ?? Promise.resolve()
    const run = generation
    const next = prev
      .then(() => {
        if (dialog.network === 'lxmf' && generation !== run)
          return update(record, { status: 'failed', error: 'not_connected' })
        return transmit(dialog, record)
      })
      .catch(() => update(record, { status: 'failed', error: 'send_failed' }))
    sendChains.set(dialog.id, next)
  }

  /** Отдать радио одно сообщение; промис — когда радио его приняло или отказало. */
  function transmit(dialog: MeshDialogRecord, record: MeshMessageRecord): Promise<void> {
    if (!stillAllowed(dialog, record)) {
      update(record, { status: 'failed', error: 'not_connected' })
      return Promise.resolve()
    }
    if (dialog.network === 'rrc')
      return useRrcStore()
        .sendMessage(dialog.id, record.text)
        .then(() => {
          update(record, { status: 'sent' })
        })
    if (dialog.network === 'lxmf') return transmitLxmf(dialog, record)
    return dialog.network === 'meshtastic'
      ? transmitMeshtastic(dialog, record)
      : transmitMeshcore(dialog, record)
  }

  /** Ждать, пока радио возьмёт сообщение; дальше статусы приходят сами. */
  function untilAccepted(
    start: (onUpdate: (patch: Partial<MeshMessageRecord>) => void) => Promise<unknown>,
    record: MeshMessageRecord
  ): Promise<void> {
    return new Promise<void>((resolve) => {
      const attempt = Symbol()
      radioAttempts.set(record, attempt)
      let released = false
      const release = (): void => {
        if (!released) {
          released = true
          resolve()
        }
      }
      start((patch) => {
        if (radioAttempts.get(record) === attempt && record.status !== 'delivered')
          update(record, patch)
        release()
      }).catch((e: unknown) => {
        if (radioAttempts.get(record) === attempt && record.status !== 'delivered')
          update(record, { status: 'failed', error: errorCode(e) })
        release()
      })
    })
  }

  function transmitMeshcore(dialog: MeshDialogRecord, record: MeshMessageRecord): Promise<void> {
    const session = useMeshConnectionStore().session
    const parsed = parseMeshDialogId(dialog.id)
    if (!session || !parsed) {
      update(record, { status: 'failed', error: 'not_connected' })
      return Promise.resolve()
    }
    if (parsed.kind === 'channel') {
      const channel = session.channels.find((c) => c.id === parsed.key)
      if (!channel) {
        update(record, { status: 'failed', error: 'channel_not_found' })
        return Promise.resolve()
      }
      return session
        .sendChannel(channel, record.text, record.senderTs)
        .then(() => update(record, { status: 'sent' }))
        .catch((e: unknown) => update(record, { status: 'failed', error: errorCode(e) }))
    }
    const peerKey = dialog.peerKey ?? session.findContact(parsed.key)?.publicKey ?? null
    if (!peerKey) {
      update(record, { status: 'failed', error: 'not_in_contacts' })
      return Promise.resolve()
    }
    return untilAccepted(
      (onUpdate) =>
        session.sendDirect(
          peerKey,
          record.text,
          record.senderTs,
          (u) => {
            const status: MeshMessageStatus = u.status
            onUpdate({ status, attempt: u.attempt, flood: u.flood, error: u.error })
          },
          () => stillAllowed(dialog, record)
        ),
      record
    )
  }

  function transmitMeshtastic(dialog: MeshDialogRecord, record: MeshMessageRecord): Promise<void> {
    const session = useMeshtasticConnectionStore().session
    const parsed = parseMeshDialogId(dialog.id)
    if (!session || !parsed) {
      update(record, { status: 'failed', error: 'not_connected' })
      return Promise.resolve()
    }
    let target: { kind: 'direct'; num: number } | { kind: 'channel'; index: number }
    if (parsed.kind === 'channel') {
      const channel = session.channels.find((c) => c.id === parsed.key)
      if (!channel) {
        update(record, { status: 'failed', error: 'channel_not_found' })
        return Promise.resolve()
      }
      target = { kind: 'channel', index: channel.index }
    } else {
      const num = nodeNumOf(parsed.key)
      if (num === null) {
        update(record, { status: 'failed', error: 'no_dialog' })
        return Promise.resolve()
      }
      target = { kind: 'direct', num }
    }
    const reaction = record.reactionTo !== undefined
    const extra = {
      replyId: reaction ? record.reactionTo : record.replyToPacket,
      emoji: reaction,
      canTransmit: () => stillAllowed(dialog, record),
      peer: dialog.peerPublicKey
        ? { publicKey: dialog.peerPublicKey, longName: dialog.name }
        : null,
    }
    return untilAccepted(async (onUpdate) => {
      const packetId = await session.sendText(
        target,
        record.text,
        (u) =>
          onUpdate({
            status: u.status,
            error: u.error,
            relayed: u.relayed,
            // Прошивка могла отбросить текст по лимиту — он ушёл под новым id.
            ...(u.packetId !== undefined ? { packetId: u.packetId } : {}),
          }),
        extra
      )
      if (record.packetId === undefined) update(record, { packetId })
    }, record)
  }

  /**
   * LXMF: узел сам выбирает способ (один пакет, Link или узел доставки) и
   * сообщает судьбу событием `state` — здесь только «узел взял».
   */
  async function transmitLxmf(dialog: MeshDialogRecord, record: MeshMessageRecord): Promise<void> {
    const to = dialog.peerKey
    if (!to) {
      update(record, { status: 'failed', error: 'no_dialog' })
      return
    }
    const run = generation
    try {
      const attachments = (record.attachments ?? []).map((a) => ({
        kind: a.kind,
        name: a.name,
        mime: a.mime,
        data: toBase64(a.data),
      }))
      // Собеседнику по mesh-маршруту — своя запись связки к первому сообщению.
      const routes = useMeshRoutesStore()
      const binding = await routes.customFor(to)
      const include =
        binding && record.routedContact && routes.returnAllowed(record.routedContact, to)
          ? binding
          : undefined
      const custom = writeRelation(record.lxmfRelation, include)
      if (run !== generation || !stillAllowed(dialog, record)) {
        update(record, { status: 'failed', error: 'not_connected' })
        return
      }
      if (!fitsLxmf(record.text, record.attachments ?? [], custom)) {
        update(record, { status: 'failed', error: 'too_large' })
        return
      }
      // Older nodes would silently downgrade Codec2 to an ordinary file, including on retry.
      if (
        record.attachments?.some(
          (a) =>
            a.kind === 'audio' &&
            a.mime.startsWith('audio/x-codec2') &&
            (!useReticulumStore().codec2 || !codecInfo(a.mime, a.data.length))
        )
      ) {
        update(record, { status: 'failed', error: 'not_supported' })
        return
      }
      let timeout: ReturnType<typeof setTimeout> | undefined
      const interrupted = new Promise<null>((resolve) => {
        const cancel = () => resolve(null)
        accepting.set(record, cancel)
        timeout = setTimeout(cancel, 60_000)
      })
      const response = await Promise.race([
        rnsSend(to, record.text, 'auto', '', attachments, custom),
        interrupted,
      ]).finally(() => clearTimeout(timeout))
      if (run !== generation) return
      if (!response?.id) return update(record, { status: 'failed', error: 'delivery_unknown' })
      const { id } = response
      if (include && early.get(id)?.state !== 'failed') routes.acceptedBinding(to, include)
      update(record, { lxmfId: id })
      lxmfRecords.set(id, record)
      deadlines.set(
        id,
        setTimeout(() => updateLxmfState(id, 'failed', 'delivery_unknown'), 15 * 60_000)
      )
      const pending = early.get(id)
      if (pending) updateLxmfState(id, pending.state, pending.reason)
    } catch (e) {
      if (run === generation) update(record, { status: 'failed', error: errorCode(e) })
    } finally {
      if (run === generation) {
        accepting.delete(record)
        if (!accepting.size) early.clear()
      }
    }
  }

  return {
    update,
    enqueue,
    updateLxmfState,
    interruptLxmf,
    resetTransmission() {
      interruptLxmf()
      sendChains.clear()
      radioAttempts = new WeakMap()
      lxmfRecords.clear()
    },
  }
}
export function errorCode(e: unknown): string {
  if (e && typeof e === 'object' && 'code' in e) {
    const code = (e as { code: unknown }).code
    // Отказ с причиной (channel_not_found) — по причине.
    const message = e instanceof Error ? e.message : ''
    if (code === 'rejected' && /^[a-z_]+$/.test(message) && message !== 'rejected') return message
    if (typeof code === 'string') return code
  }
  return 'send_failed'
}

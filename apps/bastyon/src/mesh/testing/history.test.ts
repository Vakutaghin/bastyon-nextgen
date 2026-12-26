// Research only. No listener, outbox or Matrix account from the application.
import { Buffer } from 'buffer'
import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { encryptedText, matrixId } from '@nextgen/messenger/direct'
import { PcryptoService } from '@nextgen/messenger/pcrypto'
import { deriveMessengerKeys } from '@/blockchain/core/keys'
import type { MeshMessageRecord } from '@/db/types'
import { directDialogId } from '../ids'
import { hashId } from '../relations'

const domain = 'mesh.test'
const account = 'PAlice'
const peer = 'PBob'
const me = matrixId(account, domain)
const other = matrixId(peer, domain)
const room = '!lab:mesh.test'
const dialog = directDialogId('lxmf', 'ab'.repeat(16), 'cd'.repeat(16))
const type = 'org.bastyon.mesh.history.v1'
const now = 1_800_000_000_000
const day = 86_400_000
const route = 'verified-test-binding'
const example: MeshMessageRecord = {
  id: dialog + '|1',
  dialogId: dialog,
  account,
  mine: true,
  senderId: 'me',
  senderName: null,
  ts: now - 1000,
  senderTs: (now - 1000) / 1000,
  dedupKey: 'local',
  routedContact: peer,
  routeSignature: route,
  status: 'delivered',
  lxmfId: 'aa'.repeat(32),
  text: 'Первый образец',
}

const keys = [1, 2].map((n) => deriveMessengerKeys(Buffer.alloc(32, n)))
const users = [me, other].map((id, i) => ({
  id,
  keys: keys[i]!.map((k) => k.public),
  dbId: i + 1,
}))
const alice = new PcryptoService(keys[0]!, me)
const bob = new PcryptoService(keys[1]!, other)
type Payload = Awaited<ReturnType<typeof encryptedText>>
type Wire = { sender: string; type: string; room_id: string; content: Payload }

// Input from the local outbox only. Peer consent represents a verified, scoped
// grant. No protocol for exchanging grants is installed in the client.
function lab(roomId = room) {
  const consent = {
    members: [me, other],
    binding: route,
    owner: account,
    granted: new Set<string>(),
    approved: new Set<string>(),
    expires: now + 600_000,
    clock: now,
    verified: true,
  }
  function eligible(m: MeshMessageRecord) {
    return (
      consent.granted.has(me) &&
      consent.granted.has(other) &&
      consent.verified &&
      consent.owner === account &&
      consent.binding === route &&
      consent.members.length === 2 &&
      consent.members.includes(me) &&
      consent.members.includes(other) &&
      consent.clock < consent.expires &&
      m.account === account &&
      m.mine &&
      m.senderId === 'me' &&
      m.dialogId === dialog &&
      m.routedContact === peer &&
      m.routeSignature === route &&
      m.status === 'delivered' &&
      !m.locallyDeleted &&
      !m.attachments &&
      !m.lxmfRelation &&
      !m.replyToPacket &&
      !m.reactionTo &&
      !m.lxmfRenderer &&
      m.text.trim() &&
      m.ts >= now - day &&
      m.ts <= now &&
      hashId(m.lxmfId) &&
      consent.approved.has(m.lxmfId)
    )
  }

  // Keep a random transaction ID across a lost response, never expose an LXMF hash in the URL.
  const transactions = new Map<string, string>()
  const done = new Set<string>()
  async function transfer(
    rows: MeshMessageRecord[],
    put: (txn: string, body: Payload) => Promise<void>
  ) {
    for (const row of rows) {
      if (!eligible(row)) continue
      const source = row.lxmfId!
      if (done.has(source)) continue
      const plain = { roomId, author: me, source, ts: row.ts, text: row.text }
      const payload = await encryptedText(alice, JSON.stringify(plain), users, 10)
      if (!eligible(row) || row.lxmfId !== source || row.ts !== plain.ts || row.text !== plain.text)
        continue
      const txn = transactions.get(source) ?? randomUUID()
      transactions.set(source, txn)
      await put(txn, payload)
      done.add(source)
    }
  }

  // Read-only archive. Never feed imports to a mesh sender or notify on replay.
  const archive = new Map<string, { text: string; ts: number }>()
  async function receive(event: Wire) {
    if (event.type !== type || event.sender !== me || event.room_id !== roomId) return
    const decrypted = await bob.decryptEvent(event, users)
    if (!decrypted) return
    const item = JSON.parse(decrypted)
    if (item.roomId !== roomId || item.author !== event.sender || !hashId(item.source)) return
    const key = JSON.stringify([roomId, item.author, item.source])
    if (!archive.has(key)) archive.set(key, { text: item.text, ts: item.ts })
  }
  function grant() {
    consent.granted.add(me).add(other)
    consent.approved.add(example.lxmfId!)
  }
  return { consent, grant, transfer, receive, archive }
}

describe('experimental mesh history export', () => {
  it('requires both grants and a selection, and checks again after encryption', async () => {
    const { consent, grant, transfer } = lab()
    const put = vi.fn()
    consent.approved.add(example.lxmfId!)
    for (const who of [[], [me], [other]]) {
      consent.granted = new Set(who)
      await transfer([example], put)
    }
    grant()
    consent.approved.clear()
    await transfer([example], put)
    grant()
    for (const who of [me, other]) {
      const job = transfer([example], put)
      consent.granted.delete(who)
      await job
      grant()
    }
    for (const change of [
      { owner: peer },
      { members: [me, other, 'third'] },
      { members: [me] },
      { verified: false },
      { binding: 'replaced' },
      { clock: consent.expires },
    ]) {
      const before = { ...consent }
      Object.assign(consent, change)
      await transfer([example], put)
      Object.assign(consent, before)
    }
    expect(put).not.toHaveBeenCalled()
    await transfer([example], put)
    expect(put).toHaveBeenCalledOnce()
  })

  it('excludes received, unlinked, deleted, ambiguous and compound messages before encryption', async () => {
    const { grant, transfer } = lab()
    grant()
    const put = vi.fn()
    const changes: Partial<MeshMessageRecord>[] = [
      { mine: false },
      { senderId: other },
      { account: peer },
      { dialogId: 'mesh:mc:1:g:2' },
      { routedContact: 'third' },
      { routeSignature: undefined },
      { lxmfId: undefined },
      { lxmfId: 'bb'.repeat(32) },
      { status: 'received' },
      { status: 'sent' },
      { status: 'failed' },
      { status: 'sending' },
      { locallyDeleted: true },
      { ts: now - day - 1 },
      { ts: now + 1 },
      { attachments: [] },
      { lxmfRelation: { kind: 'reply', target: 'id', quote: 'other text' } },
      { reactionTo: 1 },
    ]
    await transfer(
      changes.map((c) => ({ ...example, ...c })),
      put
    )
    expect(put).not.toHaveBeenCalled()
  })

  it('deduplicates by source, not by text, and never reflects a replay', async () => {
    const { grant, consent, transfer, receive, archive } = lab()
    grant()
    const second = { ...example, id: '2', lxmfId: 'bb'.repeat(32) }
    consent.approved.add(second.lxmfId)
    const events: Wire[] = []
    const put = vi.fn(async (_txn: string, content: Payload) => {
      events.push({ sender: me, room_id: room, type, content })
    })
    await transfer([example, second, example], put)
    const event = events[0]!
    await receive({ ...event, sender: other })
    await receive({ ...event, room_id: '!elsewhere:mesh.test' })
    expect(archive.size).toBe(0)
    for (const e of [...events, ...events]) await receive(e)
    expect(archive.size).toBe(2)
    expect(put).toHaveBeenCalledTimes(2)
  })
})

// Optional integration test started by scripts/test-mesh-history.py. Only
// loopback, ephemeral credentials, no tokens or message bodies in errors.
const port = process.env.MESH_SYNAPSE_PORT
it.skipIf(!port)(
  'retries a lost PUT in a private Synapse room without notifying the peer',
  async () => {
    if (!/^\d+$/.test(port!)) throw new Error('Invalid local port')
    async function api(path: string, token = '', body?: unknown, method = body ? 'POST' : 'GET') {
      const res = await fetch('http://127.0.0.1:' + port + '/_matrix/client/v3/' + path, {
        method,
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
      const data = await res.json()
      if (!res.ok)
        throw new Error(method + ' ' + path.split('/')[0] + ' ' + res.status + ' ' + data.errcode)
      return data
    }
    async function register(id: string): Promise<string> {
      const data = await api('register', '', {
        username: id.slice(1).split(':')[0],
        password: randomUUID(),
        auth: { type: 'm.login.dummy' },
      })
      expect(data.user_id).toBe(id)
      return data.access_token
    }
    const a = await register(me)
    const b = await register(other)
    const id: string = (
      await api('createRoom', a, {
        preset: 'private_chat',
        is_direct: true,
        invite: [other],
        creation_content: { 'm.federate': false },
      })
    ).room_id
    const base = 'rooms/' + encodeURIComponent(id) + '/'
    await api(base + 'join', b, {})
    const members = async () => Object.keys((await api(base + 'joined_members', a)).joined)
    const before = await api('sync?timeout=0', b)
    const { consent, grant, transfer, receive, archive } = lab(id)
    consent.members = await members()
    grant()
    const rows = [{ ...example, mine: false, senderId: other, text: 'incoming-only' }, example]
    let lost = true
    const ids: string[] = []
    const put = async (txn: string, payload: Payload) => {
      ids.push((await api(base + 'send/' + type + '/' + txn, a, payload, 'PUT')).event_id)
      if (lost) {
        lost = false
        throw new Error('response lost')
      }
    }
    consent.granted.delete(other)
    await transfer(rows, put)
    expect(ids).toHaveLength(0)
    grant()
    await expect(transfer(rows, put)).rejects.toThrow('response lost')
    consent.granted.delete(me)
    await transfer(rows, put)
    expect(ids).toHaveLength(1)
    grant()
    await transfer(rows, put)
    expect(ids).toHaveLength(2)
    expect(ids[0]).toBe(ids[1])
    const after = await api('sync?timeout=0&since=' + encodeURIComponent(before.next_batch), b)
    const joined = after.rooms.join[id]
    const events: Wire[] = joined.timeline.events.filter((e: Wire) => e.type === type)
    expect(events).toHaveLength(1)
    const remote = (await api(base + 'messages?dir=b&limit=50', b)).chunk.filter(
      (e: Wire) => e.type === type || e.type === 'm.room.message'
    )
    expect(remote).toHaveLength(1)
    const sent: Wire = remote[0]
    expect(Object.keys(sent.content).sort()).toEqual(['block', 'body', 'version'])
    for (const secret of [
      example.text,
      example.lxmfId!,
      dialog,
      'incoming-only',
      String(example.ts),
    ]) {
      expect(JSON.stringify(sent).includes(secret)).toBe(false)
    }
    expect(JSON.parse((await alice.decryptEvent(sent, users))!)).toEqual({
      author: me,
      source: example.lxmfId,
      roomId: id,
      ts: example.ts,
      text: example.text,
    })
    await receive(sent)
    await receive({ ...events[0]!, room_id: id })
    expect([...archive.values()]).toEqual([{ text: example.text, ts: example.ts }])
    expect(joined.unread_notifications?.notification_count ?? 0).toBe(0)
    const notifications = async () =>
      (await api('notifications', b)).notifications.map(
        (n: { event: { event_id: string } }) => n.event.event_id
      )
    expect(await notifications()).not.toContain(ids[0])
    // A normal message in the same room must trigger the counter (positive control).
    const control = await api(
      base + 'send/m.room.message/' + randomUUID(),
      a,
      { msgtype: 'm.text', body: 'control' },
      'PUT'
    )
    await vi.waitFor(async () => expect(await notifications()).toContain(control.event_id), {
      timeout: 3000,
    })
    expect(await notifications()).not.toContain(ids[0])
    await api(base + 'redact/' + ids[0] + '/' + randomUUID(), a, {}, 'PUT')
    expect((await api(base + 'event/' + ids[0], b)).content).toEqual({})
    expect(archive.size).toBe(1) // Redaction cannot erase a copy that has already been read.
  },
  30000
)

// Сторы mesh-переписки с радио Meshtastic поверх настоящей Dexie
// (fake-indexeddb) и поддельных радио: подключение, приём ЛС и канала,
// доставка, ответы и реакции в обе стороны, ключ собеседника в диалоге,
// первичная настройка региона с перезагрузкой, сброс при выходе.

import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ address: 'PAliceAddressXXXXXXXXXXXXXXXXXXXX' as string | null }))
vi.mock('@/blockchain', () => ({ useAuthStore: () => auth }))
const notify = vi.hoisted(() => vi.fn())
vi.mock('@/composables/use-browser-notifications', () => ({ notifyMessage: notify }))
vi.mock('@/assets/sounds/glass.mp3', () => ({ default: 'glass.mp3' }))

const radio = vi.hoisted(() => ({ current: null as null | { connect: () => unknown } }))
vi.mock('../radio/open-link', () => ({
  openFrameLink: async () => {
    throw Object.assign(new Error('port_not_found: gone'), { code: 'port_not_found' })
  },
  openPacketLink: async () => {
    if (!radio.current)
      throw Object.assign(new Error('port_not_found: gone'), { code: 'port_not_found' })
    return radio.current.connect()
  },
  targetLabel: (t: { transport: string; path?: string; host?: string }) =>
    t.path ?? t.host ?? t.transport,
}))

import { db, resetDbAvailabilityForTests } from '@/db/database'
import { useMeshRoutesStore } from './mesh-routes-store'
import { nodeKey } from '../ids'
import { MeshtasticSession, type MtIncoming } from '../meshtastic/session'
import { FakeMeshAir, FakeMeshtasticDevice } from '../meshtastic/testing/fake-device'
import { useMeshChatStore } from './mesh-chat-store'
import {
  MESHTASTIC_SESSION_OPTIONS,
  useMeshtasticConnectionStore,
} from './meshtastic-connection-store'
import { RECONNECT_DELAYS } from './radio-common'

const FAST = { textSpacingMs: 0, keyWaitMs: 100, adminTimeoutMs: 500, setClock: false }
Object.assign(MESHTASTIC_SESSION_OPTIONS, FAST)
const TARGET = { transport: 'serial' as const, path: '/dev/cu.usbmodem1101' }

let air: FakeMeshAir
let alice: FakeMeshtasticDevice
let bob: FakeMeshtasticDevice
let bobSession: MeshtasticSession
let bobInbox: MtIncoming[]

beforeEach(async () => {
  resetDbAvailabilityForTests()
  await Promise.all(db.tables.map((t) => t.clear()))
  localStorage.clear()
  setActivePinia(createPinia())
  auth.address = 'PAliceAddressXXXXXXXXXXXXXXXXXXXX'
  notify.mockClear()
  air = new FakeMeshAir()
  alice = new FakeMeshtasticDevice(air, { longName: 'Alice' })
  bob = new FakeMeshtasticDevice(air, { longName: 'Bob' })
  alice.learn(bob)
  bob.learn(alice)
  radio.current = alice
  bobSession = MeshtasticSession.create(bob.connect(), FAST)
  bobInbox = []
  bobSession.on('message', (m) => bobInbox.push(m))
  await bobSession.start()
})

afterEach(async () => {
  await useMeshtasticConnectionStore().disconnect()
  await bobSession.close()
})

async function connected() {
  const conn = useMeshtasticConnectionStore()
  expect(await conn.connect(TARGET)).toBeNull()
  return conn
}

describe('meshtastic connection', () => {
  it('rejects a different radio at the same saved endpoint before loading its backlog', async () => {
    const conn = await connected()
    conn.autoConnect = true
    await conn.reset()
    radio.current = new FakeMeshtasticDevice(air, { longName: 'Other' })
    expect(await conn.autostart()).toBe('radio_changed')
    expect(conn.status).toBe('idle')
    expect(conn.session).toBeNull()
    expect(conn.self).toBeNull()
    expect(await conn.connect(TARGET)).toBeNull()
    expect(conn.autoConnect).toBe(false)
  })

  it('connects, loads the node, the nodes and the channels, and remembers the device', async () => {
    const conn = await connected()
    expect(conn.status).toBe('connected')
    expect(conn.self?.longName).toBe('Alice')
    expect(conn.selfKey).toBe(nodeKey(alice.nodeNum))
    expect(conn.nodes.map((n) => n.user?.longName)).toEqual(['Bob'])
    expect(conn.channels.map((c) => c.name)).toEqual(['LongFast'])
    expect(conn.regionUnset).toBe(false)
    expect(JSON.parse(localStorage.getItem(`BST_MESH_DEVICE_${auth.address}`)!)).toEqual({
      meshtastic: TARGET,
    })
  })

  it('sets the region of a new radio and comes back after its reboot', async () => {
    const saved = [...RECONNECT_DELAYS]
    RECONNECT_DELAYS.splice(0, RECONNECT_DELAYS.length, 20, 20)
    try {
      alice.lora.region = 0
      const conn = await connected()
      expect(conn.regionUnset).toBe(true)
      // Переходы статуса: переподключение проходит быстрее опроса waitFor.
      const seen: string[] = []
      conn.$subscribe(() => {
        if (seen[seen.length - 1] !== conn.status) seen.push(conn.status)
      })
      expect(await conn.setRadio({ region: 9 })).toBe(true)
      expect(conn.rebooting).toBe(true)
      await vi.waitFor(() => expect(seen).toContain('reconnecting'))
      await vi.waitFor(() => expect(conn.status).toBe('connected'))
      await vi.waitFor(() => expect(conn.regionUnset).toBe(false))
      expect(conn.regionUnset).toBe(false)
      expect(conn.rebooting).toBe(false)
      expect(alice.reboots).toBe(1)
    } finally {
      RECONNECT_DELAYS.splice(0, RECONNECT_DELAYS.length, ...saved)
    }
  })
})

describe('meshtastic chats', () => {
  it('warns after disconnect when the peer got the text but its ACK was lost', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const id = await chat.ensureMeshtasticDirectDialog(alice.nodeNum, {
      num: bob.nodeNum,
      name: 'Bob',
    })
    air.dropAcks = true
    await chat.send(id, 'missing ack')
    await vi.waitFor(() => expect(bobInbox).toHaveLength(1))
    await conn.disconnect()
    await vi.waitFor(() =>
      expect(chat.messengerMessages(id)[0]).toMatchObject({
        status: 'failed',
        deliveryUnknown: true,
      })
    )
    await connected()
    const msg = chat.messages[id]![0]!
    expect(await chat.retry(id, msg.id, async () => false)).toBe(false)
    expect(bobInbox).toHaveLength(1)
  })

  it('recovers direct sends still awaiting an ACK without replaying them after restart', async () => {
    await connected()
    const chat = useMeshChatStore()
    const id = await chat.ensureMeshtasticDirectDialog(alice.nodeNum, {
      num: bob.nodeNum,
      name: 'Bob',
    })
    air.dropAcks = true
    await chat.send(id, 'no ack')
    await vi.waitFor(async () => expect((await db.meshMessages.toArray())[0]?.status).toBe('sent'))
    chat.reset()
    await chat.openDialog(id)
    expect(chat.messengerMessages(id)[0]).toMatchObject({ status: 'failed', deliveryUnknown: true })
    const [saved] = await db.meshMessages.toArray()
    expect(saved?.error).toBe('delivery_unknown')
    expect(bobInbox).toHaveLength(1)
  })

  it('stores a direct message from a node and keeps its key in the dialog', async () => {
    await connected()
    const chat = useMeshChatStore()
    bob.sendTextFromHere(alice.nodeNum, 'Привет, Алиса')
    // A new dialog exists before the incoming message is committed.
    await vi.waitFor(() => {
      expect(chat.dialogs).toHaveLength(1)
      expect(chat.dialogs[0]).toMatchObject({
        id: `mesh:mt:${nodeKey(alice.nodeNum)}:u:${nodeKey(bob.nodeNum)}`,
        network: 'meshtastic',
        kind: 'direct',
        name: 'Bob',
        lastText: 'Привет, Алиса',
        unread: 1,
      })
      expect(notify).toHaveBeenCalledWith('Bob', 'Привет, Алиса')
    })
    // Ключ Боба приложение запоминает, пока радио его знает.
    await vi.waitFor(() =>
      expect(chat.dialogs[0]!.peerPublicKey).toBe(
        Array.from(bob.user.publicKey, (b) => b.toString(16).padStart(2, '0')).join('')
      )
    )
  })

  it('pins the first key, blocks a change across restarts and requires the exact candidate', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const id = await chat.ensureMeshtasticDirectDialog(alice.nodeNum, {
      num: bob.nodeNum,
      name: 'Bob',
    })
    const old = chat.dialogs[0]!.peerPublicKey
    expect(old).toBeTruthy()
    const user = conn.session!.node(bob.nodeNum)!.user!
    const peer = () => ({ name: 'Renamed', publicKey: user.publicKey })
    await chat.syncMeshtasticPeers(conn.selfKey!, peer, [])
    expect(chat.canSend(id)).toBe(true)
    const key = 'a2'.repeat(32)
    user.publicKey = key
    await chat.syncMeshtasticPeers(conn.selfKey!, peer, [])
    expect(chat.dialogs[0]).toMatchObject({ peerPublicKey: old, pendingPublicKey: key })
    chat.reset()
    await chat.ensureLoaded()
    expect(chat.canSend(id)).toBe(false)
    expect(await chat.send(id, 'blocked')).toMatchObject({ ok: false })
    expect(await chat.resolveKey(id, 'a3'.repeat(32))).toBe(false)
    expect(bobInbox).toHaveLength(0)
    expect(await chat.resolveKey(id, key)).toBe(true)
    chat.reset()
    await chat.ensureLoaded()
    expect(chat.dialogs[0]!.peerPublicKey).toBe(key)
    expect(chat.canSend(id)).toBe(true)
  })

  it('never trusts a conflicting key over a binding, including after a radio write failure', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const key = conn.session!.node(bob.nodeNum)!.user!.publicKey!
    const route = useMeshRoutesStore()
    vi.spyOn(route, 'routeFor').mockReturnValue({
      binding: { key },
    } as NonNullable<ReturnType<typeof route.routeFor>>)
    const candidate = 'bc'.repeat(32)
    conn.session!.node(bob.nodeNum)!.user!.publicKey = candidate
    const id = await chat.ensureMeshtasticDirectDialog(alice.nodeNum, {
      num: bob.nodeNum,
      name: 'Bob',
    })
    expect(chat.dialogs[0]).toMatchObject({ peerPublicKey: key, pendingPublicKey: candidate })
    const write = vi.spyOn(conn.session!, 'addContact').mockRejectedValueOnce(new Error('rejected'))
    expect(await chat.resolveKey(id, candidate)).toBe(false)
    expect(chat.canSend(id)).toBe(false)
    expect(await chat.resolveKey(id, candidate)).toBe(true)
    expect(write).toHaveBeenCalledWith(bob.nodeNum, expect.objectContaining({ publicKey: key }))
    expect(chat.canSend(id)).toBe(true)
  })

  it('rejects an incoming conflicting key without replacing the pinned contact or preview', async () => {
    await connected()
    const chat = useMeshChatStore()
    const id = await chat.ensureMeshtasticDirectDialog(alice.nodeNum, {
      num: bob.nodeNum,
      name: 'Bob',
    })
    const old = chat.dialogs[0]!.peerPublicKey
    await chat.receiveMeshtastic(
      {
        kind: 'direct',
        from: bob.nodeNum,
        fromKey: 'bc'.repeat(32),
        fromName: 'Other',
        text: 'blocked',
        packetId: 123,
        pki: true,
        rxTime: 2,
        snr: null,
        rssi: null,
        hops: null,
        viaMqtt: false,
        replyId: null,
        reaction: false,
      },
      alice.nodeNum
    )
    expect(chat.canSend(id)).toBe(false)
    expect(chat.dialogs[0]).toMatchObject({
      name: 'Bob',
      peerPublicKey: old,
      unread: 0,
      lastText: '',
    })
    expect(notify).not.toHaveBeenCalled()
    expect(await chat.resolveKey(id, 'bc'.repeat(32), true)).toBe(true)
    expect(chat.dialogs[0]!.peerPublicKey).toBe(old)
    expect(chat.canSend(id)).toBe(true)
  })

  it('sends a direct message and shows the recipient ACK', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const id = await chat.ensureMeshtasticDirectDialog(conn.self!.nodeNum, {
      num: bob.nodeNum,
      name: 'Bob',
    })
    expect(await chat.send(id, 'Привет из Bastyon')).toEqual({ ok: true })
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]!.status).toBe('delivered'))
    await vi.waitFor(() => expect(bobInbox.map((m) => m.text)).toEqual(['Привет из Bastyon']))
    expect(bobInbox[0]).toMatchObject({ kind: 'direct', pki: true })
  })

  it('hands the radio the key the app remembered when the radio forgot the node', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const id = await chat.ensureMeshtasticDirectDialog(conn.self!.nodeNum, {
      num: bob.nodeNum,
      name: 'Bob',
    })
    // Раньше приложение видело ключ Боба; радио его вытеснило, а Боб молчит.
    const dialog = chat.dialogs.find((d) => d.id === id)!
    dialog.peerPublicKey = Array.from(bob.user.publicKey, (b) =>
      b.toString(16).padStart(2, '0')
    ).join('')
    alice.nodeDb.delete(bob.nodeNum)
    conn.session!.nodes.delete(bob.nodeNum)
    bob.nodeInfoThrottled = true
    expect(await chat.send(id, 'Ключ из памяти')).toEqual({ ok: true })
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]!.status).toBe('delivered'))
    expect(alice.nodeDb.get(bob.nodeNum)?.isFavorite).toBe(true)
  })

  it('shows replies and reactions from the other side on the right messages', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const id = await chat.ensureMeshtasticDirectDialog(conn.self!.nodeNum, {
      num: bob.nodeNum,
      name: 'Bob',
    })
    await chat.send(id, 'Как дела?')
    await vi.waitFor(() => expect(bobInbox).toHaveLength(1))
    const question = bobInbox[0]!.packetId
    bob.sendTextFromHere(alice.nodeNum, 'Отлично', { replyId: question })
    bob.sendTextFromHere(alice.nodeNum, '👍', { replyId: question, emoji: true })
    // The reply and reaction arrive in separate transactions. Only the reply
    // changes the number of visible messages.
    await vi.waitFor(() => {
      expect(chat.messengerMessages(id)).toHaveLength(2)
      expect(chat.messengerMessages(id)[0]?.reactions).toEqual([{ key: '👍', count: 1 }])
    })
    const [mine, reply] = chat.messengerMessages(id)
    expect(mine!.text).toBe('Как дела?')
    expect(reply!.text).toBe('Отлично')
    expect(reply!.replyTo).toEqual({ id: mine!.id })
    // Реакция не «новое сообщение»: непрочитанных — только ответ.
    expect(chat.dialogs[0]!.unread).toBe(1)
    expect(chat.dialogs[0]!.lastText).toBe('Отлично')
  })

  it('replies and reacts to a message over the radio', async () => {
    await connected()
    const chat = useMeshChatStore()
    const bobPacket = bob.sendTextFromHere(alice.nodeNum, 'Встретимся в 7?')
    await vi.waitFor(() => expect(chat.dialogs).toHaveLength(1))
    const id = chat.dialogs[0]!.id
    await chat.openDialog(id)
    const incoming = chat.messengerMessages(id)[0]!
    expect(incoming.meshReplyable).toBe(true)

    expect(await chat.send(id, 'Да', { replyTo: incoming.id })).toEqual({ ok: true })
    await vi.waitFor(() => expect(bobInbox.map((m) => m.text)).toEqual(['Да']))
    expect(bobInbox[0]!.replyId).toBe(bobPacket)

    expect(await chat.react(id, incoming.id, '❤️')).toBe(true)
    await vi.waitFor(() => expect(bobInbox).toHaveLength(2))
    expect(bobInbox[1]).toMatchObject({ text: '❤️', reaction: true, replyId: bobPacket })
    expect(chat.messengerMessages(id)[0]!.reactions).toEqual([{ key: '❤️', count: 1, my: true }])
  })

  it('talks in the primary channel', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const id = await chat.ensureMeshtasticChannelDialog(conn.self!.nodeNum, conn.channels[0]!)
    expect(chat.dialogs.find((d) => d.id === id)).toMatchObject({
      kind: 'channel',
      channelKind: 'public',
      name: 'LongFast',
    })
    await chat.send(id, 'Всем привет')
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]!.status).toBe('delivered'))
    await vi.waitFor(() =>
      expect(bobInbox.filter((m) => m.kind === 'channel').map((m) => m.text)).toEqual([
        'Всем привет',
      ])
    )
    bob.sendTextFromHere('broadcast', 'И тебе')
    await vi.waitFor(() => expect(chat.messengerMessages(id)).toHaveLength(2))
    expect(chat.messengerMessages(id)[1]).toMatchObject({ text: 'И тебе', senderName: 'Bob' })
  })

  it('does not send while the radio has no region', async () => {
    alice.lora.region = 0
    const conn = await connected()
    const chat = useMeshChatStore()
    const id = await chat.ensureMeshtasticChannelDialog(conn.self!.nodeNum, conn.channels[0]!)
    expect(chat.canSend(id)).toBe(false)
    expect(await chat.send(id, 'алло')).toEqual({ ok: false, error: 'not_connected' })
  })

  it('disconnects the radio on reset and wipes the account history on purge', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    bob.sendTextFromHere(alice.nodeNum, 'до выхода')
    await vi.waitFor(() => expect(chat.dialogs).toHaveLength(1))
    await conn.reset()
    expect(conn.status).toBe('idle')
    expect(conn.self).toBeNull()
    chat.reset({ purge: true })
    await vi.waitFor(async () => expect(await db.meshDialogs.count()).toBe(0))
  })
})

it.each([false, undefined])('isolates direct packets without PKI (%s)', async (pki) => {
  await connected()
  const chat = useMeshChatStore()
  const id = await chat.ensureMeshtasticDirectDialog(alice.nodeNum, { num: bob.nodeNum, name: 'B' })
  await chat.receiveMeshtastic(
    {
      kind: 'direct',
      from: bob.nodeNum,
      fromKey: chat.dialogs[0]!.peerPublicKey,
      fromName: 'B',
      text: 'test',
      packetId: 12,
      pki,
      rxTime: 1,
    } as never,
    alice.nodeNum
  )
  const other = chat.dialogs.find((d) => d.unverified)!
  expect(chat.canSend(other.id)).toBe(false)
  expect(await chat.exportMessages(id)).toEqual([])
  expect((await chat.exportMessages(other.id))[0]?.text).toBe('test')
  expect(notify).not.toHaveBeenCalled()
})

it('resumes Store & Forward manually after a break, deduplicates replay and isolates forwarded DMs', async () => {
  const { create, toBinary } = await import('@bufbuild/protobuf')
  const { StoreForward, Portnums } = await import('@meshtastic/protobufs')
  const { randomPsk } = await import('../meshtastic/channels')
  const key = randomPsk()
  alice.setChannel(1, 'Team', key)
  bob.setChannel(1, 'Team', key)
  const conn = await connected()
  const chat = useMeshChatStore()
  const id = await chat.ensureMeshtasticChannelDialog(alice.nodeNum, conn.channels[1]!)
  const router = bob.nodeNum
  function inject(rr: number, packetId: number, from = router) {
    const payload = toBinary(
      StoreForward.StoreAndForwardSchema,
      create(StoreForward.StoreAndForwardSchema, {
        rr,
        variant:
          rr === 6
            ? { case: 'history', value: { historyMessages: 3, window: 3600000 } }
            : { case: 'text', value: new TextEncoder().encode('Sample ' + packetId) },
      })
    )
    alice.inject({
      from,
      to: alice.nodeNum,
      channel: 1,
      id: packetId,
      pkiEncrypted: true,
      payloadVariant: {
        case: 'decoded',
        value: { portnum: Portnums.PortNum.STORE_FORWARD_APP, payload },
      },
    })
  }
  await conn.session!.requestDiagnostics('history', router, 1)
  await chat.openDialog(id)
  inject(6, 90)
  inject(9, 10, 91)
  await vi.waitFor(() => expect(chat.messengerMessages(id)).toHaveLength(1))
  alice.drop()
  expect(await conn.connect(TARGET)).toBeNull()
  await conn.session!.requestDiagnostics('history', router, 1)
  inject(6, 92)
  inject(9, 10, 91)
  inject(9, 10, 91)
  inject(9, 11, 91)
  inject(8, 12)
  await vi.waitFor(async () => {
    expect(chat.messengerMessages(id).map((m) => m.text)).toEqual(['Sample 10', 'Sample 11'])
    expect(conn.measurements?.history).toMatchObject({ state: 'done', count: 3 })
    const dm = chat.dialogs.find((d) => d.unverified)!
    expect((await chat.exportMessages(dm.id))[0]?.text).toBe('Sample 12')
    expect(chat.canSend(dm.id)).toBe(false)
  })
})

// Сторы mesh-переписки поверх настоящей Dexie (fake-indexeddb) и поддельных
// радио MeshCore: подключение, приём (с повторами ЛС от радио), непрочитанные,
// отправка с подтверждением, длинный текст частями, каналы, обрыв связи,
// очистка при выходе. Сеть и радио подменены, логика сторов — настоящая.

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
    if (!radio.current)
      throw Object.assign(new Error('port_not_found: gone'), { code: 'port_not_found' })
    return radio.current.connect()
  },
  targetLabel: (t: { transport: string; path?: string; host?: string }) =>
    t.path ?? t.host ?? t.transport,
}))

import { useMeshRoutesStore } from './mesh-routes-store'
import { meshAPI } from '@/db/apis/mesh-api'
import { db, resetDbAvailabilityForTests } from '@/db/database'
import { useMessengerUiStore } from '@/features/messenger/store/messenger-ui-store'
import { PUBLIC_CHANNEL_SECRET } from '../meshcore/constants'
import { MeshCoreClient } from '../meshcore/client'
import { MeshCoreSession } from '../meshcore/session'
import { FakeAir, FakeCompanion, FakeRoomServer } from '../meshcore/testing/fake-companion'
import { useMeshChatStore } from './mesh-chat-store'
import {
  MESH_SESSION_OPTIONS,
  RECONNECT_DELAYS,
  useMeshConnectionStore,
} from './mesh-connection-store'

const FAST = { minAckWaitMs: 40, maxAckWaitMs: 120, busyRetryMs: 10, pollIntervalMs: 0 }
// Сеанс стора — с теми же короткими ожиданиями ACK.
Object.assign(MESH_SESSION_OPTIONS, FAST)
const TARGET = { transport: 'serial' as const, path: '/dev/cu.usbserial-0001' }

let air: FakeAir
let alice: FakeCompanion
let bob: FakeCompanion
let bobSession: MeshCoreSession

beforeEach(async () => {
  resetDbAvailabilityForTests()
  await Promise.all(db.tables.map((t) => t.clear()))
  localStorage.clear()
  setActivePinia(createPinia())
  auth.address = 'PAliceAddressXXXXXXXXXXXXXXXXXXXX'
  notify.mockClear()
  air = new FakeAir()
  const channels = [{ name: 'Public', secret: PUBLIC_CHANNEL_SECRET }]
  alice = new FakeCompanion(air, { name: 'Alice', channels })
  bob = new FakeCompanion(air, { name: 'Bob', channels })
  FakeCompanion.introduce(alice, bob)
  radio.current = alice
  bobSession = await MeshCoreSession.open(bob.connect(), FAST)
})

afterEach(async () => {
  await useMeshConnectionStore().disconnect()
  await bobSession.close()
  vi.restoreAllMocks()
})

async function connected() {
  const conn = useMeshConnectionStore()
  expect(await conn.connect(TARGET)).toBeNull()
  return conn
}

describe('mesh connection', () => {
  it('rejects a different radio at the same saved endpoint before loading its backlog', async () => {
    const conn = await connected()
    conn.autoConnect = true
    await conn.reset()
    radio.current = new FakeCompanion(air, { name: 'Other', channels: [] })
    expect(await conn.autostart()).toBe('radio_changed')
    expect(conn.status).toBe('idle')
    expect(conn.session).toBeNull()
    expect(conn.self).toBeNull()
    expect(await conn.connect(TARGET)).toBeNull()
    expect(conn.autoConnect).toBe(false)
  })

  it('connects, loads the node and remembers the device', async () => {
    const conn = await connected()
    expect(conn.status).toBe('connected')
    expect(conn.self?.name).toBe('Alice')
    expect(conn.chatContacts.map((c) => c.name)).toEqual(['Bob'])
    expect(conn.channels.map((c) => c.name)).toEqual(['Public'])
    await vi.waitFor(() => expect(conn.battery?.millivolts).toBe(4012))
    expect(JSON.parse(localStorage.getItem(`BST_MESH_DEVICE_${auth.address}`)!)).toEqual({
      meshcore: TARGET,
    })
  })

  it('still reads the last radio saved before Meshtastic appeared', () => {
    localStorage.setItem(`BST_MESH_DEVICE_${auth.address}`, JSON.stringify(TARGET))
    const conn = useMeshConnectionStore()
    conn.refreshLastDevice()
    expect(conn.lastDevice).toEqual(TARGET)
  })

  it('reports why it could not connect', async () => {
    radio.current = null
    const conn = useMeshConnectionStore()
    expect(await conn.connect(TARGET)).toBe('port_not_found')
    expect(conn.status).toBe('idle')
    expect(conn.error).toBe('port_not_found')
  })

  it('reconnects after the radio drops, not after a disconnect', async () => {
    const saved = [...RECONNECT_DELAYS]
    RECONNECT_DELAYS.splice(0, RECONNECT_DELAYS.length, 20, 20)
    try {
      const conn = await connected()
      alice.drop()
      expect(conn.status).toBe('reconnecting')
      await vi.waitFor(() => expect(conn.status).toBe('connected'))

      await conn.disconnect()
      expect(conn.status).toBe('idle')
      expect(conn.error).toBeNull()

      // Радио пропало насовсем: попытки кончаются, остаётся понятная ошибка.
      await conn.connect(TARGET)
      radio.current = null
      alice.drop()
      await vi.waitFor(() => expect(conn.status).toBe('idle'))
      expect(conn.error).toBe('device_lost')
    } finally {
      RECONNECT_DELAYS.splice(0, RECONNECT_DELAYS.length, ...saved)
    }
  })
})

describe('mesh chats', () => {
  it('stores an incoming message once even when the radio repeats it', async () => {
    await connected()
    const chat = useMeshChatStore()
    // ACK до Боба не доходит — его радио повторяет сообщение ещё трижды.
    air.dropAcks = 3
    await bobSession.sendDirect(alice.publicKey, 'Ты где?', 1_750_000_500, () => {})
    await vi.waitFor(() => expect(chat.dialogs).toHaveLength(1))
    const dialog = chat.dialogs[0]!
    expect(dialog).toMatchObject({ kind: 'direct', name: 'Bob', lastText: 'Ты где?', unread: 1 })
    await vi.waitFor(async () => expect(await db.meshMessages.count()).toBe(1))
    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith('Bob', 'Ты где?')

    // После перезапуска диалог доступен и без адаптера.
    await useMeshConnectionStore().disconnect()
    radio.current = null
    setActivePinia(createPinia())
    const again = useMeshChatStore()
    await again.openDialog(dialog.id)
    expect(again.messengerMessages(dialog.id).map((m) => m.text)).toEqual(['Ты где?'])
    expect(again.dialogs[0]!.unread).toBe(0)
    expect(await useMeshConnectionStore().connect(TARGET)).toBe('port_not_found')
    expect(again.messengerMessages(dialog.id)).toHaveLength(1)
  })

  it('does not count a message in the chat that is open on screen', async () => {
    await connected()
    const chat = useMeshChatStore()
    const conn = useMeshConnectionStore()
    const id = await chat.ensureDirectDialog(conn.self!.publicKey, conn.chatContacts[0]!)
    const ui = useMessengerUiStore()
    ui.isOpen = true
    ui.switchToChat(id)
    await bobSession.sendDirect(alice.publicKey, 'на экране', 1_750_000_600, () => {})
    await vi.waitFor(() => expect(chat.dialogs[0]!.lastText).toBe('на экране'))
    expect(chat.dialogs[0]!.unread).toBe(0)
    expect(notify).not.toHaveBeenCalled()
  })

  it('sends a direct message and shows the delivery', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const inbox: string[] = []
    bobSession.on('message', (m) => inbox.push(m.text))
    const id = await chat.ensureDirectDialog(conn.self!.publicKey, conn.chatContacts[0]!)
    expect(await chat.send(id, 'Привет!')).toEqual({ ok: true })
    const mine = chat.messengerMessages(id)
    expect(mine).toHaveLength(1)
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]!.status).toBe('delivered'))
    await vi.waitFor(() => expect(inbox).toEqual(['Привет!']))
    expect(chat.dialogs[0]).toMatchObject({ lastText: 'Привет!', lastMine: true })
  })

  it('splits a long Cyrillic text into numbered parts and keeps their order', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const inbox: string[] = []
    bobSession.on('message', (m) => inbox.push(m.text))
    const id = await chat.ensureDirectDialog(conn.self!.publicKey, conn.chatContacts[0]!)
    const long = 'Проверка связи через радио. '.repeat(8).trim() // ~420 байт
    expect(await chat.send(id, long)).toEqual({ ok: true })
    const parts = chat.messengerMessages(id).map((m) => m.text)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts[0]).toMatch(/^\(1\/\d\) /)
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(160)
    await vi.waitFor(() => expect(inbox).toHaveLength(parts.length))
    expect(inbox).toEqual(parts)

    const tooLong = 'я'.repeat(1000)
    expect(await chat.send(id, tooLong)).toEqual({ ok: false, error: 'too_long' })
  })

  it('channels: own messages go out, others arrive with the sender name', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const id = await chat.ensureChannelDialog(conn.self!.publicKey, conn.channels[0]!)
    expect(chat.textLimit(id)).toBe(160 - 'Alice: '.length)
    await chat.send(id, 'всем привет')
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]!.status).toBe('sent'))

    await bobSession.sendChannel(bobSession.channels[0]!, 'и тебе', 1_750_000_700)
    await vi.waitFor(() =>
      expect(chat.dialogs.find((d) => d.id === id)!.lastText).toBe('Bob: и тебе')
    )
    await chat.openDialog(id)
    const list = chat.messengerMessages(id)
    const last = list[list.length - 1]!
    expect(last).toMatchObject({ text: 'и тебе', senderName: 'Bob' })
  })

  it('refuses to send without the radio and keeps failed parts for a retry', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const id = await chat.ensureDirectDialog(conn.self!.publicKey, conn.chatContacts[0]!)
    air.dropMessages = 100
    await chat.send(id, 'в пустоту')
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]!.status).toBe('failed'), {
      timeout: 4000,
    })
    expect(chat.messengerMessages(id)[0]?.deliveryUnknown).toBe(true)
    air.dropMessages = 0
    const failed = chat.messengerMessages(id)[0]!
    expect(await chat.retry(id, failed.id, async () => true)).toBe(true)
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]!.status).toBe('delivered'))

    await conn.disconnect()
    expect(chat.canSend(id)).toBe(false)
    expect(await chat.send(id, 'нет радио')).toEqual({ ok: false, error: 'not_connected' })
  })

  function receiveDirect() {
    return useMeshChatStore().receive(
      {
        kind: 'direct',
        peerKey: bob.publicKey,
        peerPrefix: bob.publicKey.slice(0, 12),
        senderName: 'Bob',
        peerName: 'Bob',
        text: 'Radio packet',
        senderTimestamp: 1_750_000_800,
        room: false,
        authorPrefix: null,
        hops: null,
        snr: null,
      },
      alice.publicKey
    )
  }

  it('keeps muted incoming messages without a notification', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const id = await chat.ensureDirectDialog(conn.self!.publicKey, conn.chatContacts[0]!)
    const ui = useMessengerUiStore()
    ui.setDialogs([{ id: '!room', muted: true, partner: { id: '@bob:example' } } as never])
    ui.setChatAlias(id, '!room')
    await receiveDirect()
    expect(chat.dialogs[0]?.unread).toBe(1)
    expect(notify).not.toHaveBeenCalled()
  })
  it('does not retransmit to a removed route', async () => {
    const conn = await connected()
    const chat = useMeshChatStore(),
      routes = useMeshRoutesStore()
    routes.ensureLoaded()
    routes.routes.test = {
      meshcore: { contact: 'test', binding: { net: 'meshcore', dest: bob.publicKey, ts: 50 } },
    } as never
    const id = await chat.ensureDirectDialog(conn.self!.publicKey, conn.chatContacts[0]!)
    air.dropMessages = 1
    const cmd = vi.spyOn(MeshCoreClient.prototype, 'sendText')
    await chat.send(id, 'test')
    await vi.waitFor(() => expect(chat.messages[id]?.[0]?.status).toBe('sent'), { interval: 2 })
    routes.forget('test', 'meshcore')
    await vi.waitFor(() => expect(chat.messages[id]?.[0]?.status).toBe('failed'))
    expect(cmd).toHaveBeenCalledTimes(1)
    expect(chat.canSend(id)).toBe(false)
  })
  it('distinguishes two new identical sends and keeps their timestamps for retries', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const id = await chat.ensureDirectDialog(conn.self!.publicKey, conn.chatContacts[0]!)
    const cmd = vi.spyOn(MeshCoreClient.prototype, 'sendText')
    air.dropAcks = 1
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now())
    try {
      await Promise.all([chat.send(id, 'same'), chat.send(id, 'same')])
    } finally {
      clock.mockRestore()
    }
    await vi.waitFor(() => expect(cmd).toHaveBeenCalledTimes(3))
    const [first, second, retry] = cmd.mock.calls.map((c) => c[2])
    expect([first, second, retry].filter((ts) => ts === first)).toHaveLength(2)
    expect(new Set([first, second, retry]).size).toBe(2)
    await vi.waitFor(() =>
      expect(chat.messages[id]?.map((m) => m.status)).toEqual(['delivered', 'delivered'])
    )
    chat.reset()
    await chat.openDialog(id)
    expect(chat.messages[id]?.map((m) => m.text)).toEqual(['same', 'same'])
    expect(new Set(chat.messages[id]?.map((m) => m.senderTs)).size).toBe(2)
  })

  it('collapses indistinguishable third-party copies but keeps the next second', async () => {
    await connected()
    const chat = useMeshChatStore()
    for (const ts of [100, 100, 101])
      await bobSession.sendDirect(alice.publicKey, 'same', ts, () => {})
    await vi.waitFor(async () => expect(await db.meshMessages.count()).toBe(2))
    expect(notify).toHaveBeenCalledTimes(2)
    expect(chat.dialogs[0]?.unread).toBe(2)
  })

  it('blocks the route when a second key with the same prefix exists only on the radio', async () => {
    const conn = await connected()
    const chat = useMeshChatStore(),
      routes = useMeshRoutesStore()
    routes.ensureLoaded()
    routes.routes.test = {
      meshcore: { contact: 'test', binding: { net: 'meshcore', dest: bob.publicKey, ts: 50 } },
    } as never
    const contact = conn.chatContacts[0]!
    const id = await chat.ensureDirectDialog(conn.self!.publicKey, contact)
    expect(chat.canSend(id)).toBe(true)
    const prefix = bob.publicKey.slice(0, 12)
    const other = { ...contact, publicKey: prefix + 'ff'.repeat(26) }
    conn.session!.contacts.set(other.publicKey, other)
    conn.contacts.push(other)
    expect(conn.session!.findContact(prefix)).toBeNull()
    expect(routes.routesFor('test')[0]?.conflict).toBe(true)
    expect(chat.canSend(id)).toBe(false)
  })

  it('never gives an earlier radio thread to a new owner after a collision', async () => {
    const conn = await connected()
    const chat = useMeshChatStore(),
      r = useMeshRoutesStore()
    r.ensureLoaded()
    const route = (contact: string, dest: string) =>
      ({ contact, binding: { net: 'meshcore', dest, ts: 50 } }) as never
    r.routes.first = { meshcore: route('first', bob.publicKey) }
    await receiveDirect()
    const old = chat.dialogs[0]!.id
    r.routes.other = { meshcore: route('other', bob.publicKey.slice(0, 12) + 'ff'.repeat(26)) }
    expect(r.contactForDest(bob.publicKey, 'meshcore')).toBeNull()
    expect(chat.canSend(old)).toBe(false)
    r.forget('first', 'meshcore')
    r.routes.other = { meshcore: route('other', bob.publicKey) }
    const id = await chat.ensureDirectDialog(conn.self!.publicKey, conn.chatContacts[0]!)
    expect(id).not.toBe(old)
    expect(await chat.exportMessages(id)).toEqual([])
    expect(await chat.exportMessages(old)).toHaveLength(1)
    expect(chat.canSend(old)).toBe(false)
  })

  it('does not transfer an in-flight packet when another account opens the same radio pair', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const add = meshAPI.addMessage
    const spy = vi.spyOn(meshAPI, 'addMessage').mockImplementationOnce(async (...args) => {
      const result = await add(...args)
      auth.address = 'PSecondAccount'
      await chat.ensureDirectDialog(conn.self!.publicKey, conn.chatContacts[0]!)
      return result
    })
    try {
      await receiveDirect()
      expect(chat.dialogs[0]).toMatchObject({ account: auth.address, unread: 0, lastText: '' })
      expect(await db.meshMessages.where('account').equals(auth.address!).count()).toBe(0)
    } finally {
      spy.mockRestore()
    }
  })

  it('shows an incoming packet once if the chat opens while the write completes', async () => {
    const chat = useMeshChatStore()
    const add = meshAPI.addMessage
    const spy = vi.spyOn(meshAPI, 'addMessage').mockImplementationOnce(async (message) => {
      const added = await add(message)
      await chat.openDialog(message.dialogId)
      return added
    })
    try {
      await receiveDirect()
      expect(chat.messengerMessages(chat.dialogs[0]!.id).map((m) => m.text)).toEqual([
        'Radio packet',
      ])
    } finally {
      spy.mockRestore()
    }
  })

  it('keeps histories separate when two accounts share the same pair of radios', async () => {
    const conn = await connected()
    const chat = useMeshChatStore()
    const first = auth.address
    const open = () => chat.ensureDirectDialog(conn.self!.publicKey, conn.chatContacts[0]!)
    const id = await open()
    await chat.send(id, 'First account')
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]?.status).toBe('delivered'))
    // A legacy row still has the plain dialog id.
    const original = chat.dialogs[0]!
    await db.meshDialogs.clear()
    await db.meshDialogs.put({ ...original })
    chat.reset()
    auth.address = 'PSecondAccount'
    await chat.ensureLoaded()
    expect(chat.dialogs).toEqual([])
    expect(await open()).toBe(id)
    await chat.openDialog(id)
    expect(chat.messengerMessages(id)).toEqual([])
    await chat.send(id, 'Second account')
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]?.status).toBe('delivered'))
    await chat.deleteDialog(id)
    chat.reset()
    auth.address = first
    await chat.openDialog(id)
    expect(chat.dialogs[0]?.lastText).toBe('First account')
    expect(chat.messengerMessages(id).map((m) => m.text)).toEqual(['First account'])
  })

  it('wipes the account history on sign-out', async () => {
    await connected()
    const chat = useMeshChatStore()
    await bobSession.sendDirect(alice.publicKey, 'секрет', 1_750_000_800, () => {})
    await vi.waitFor(async () => expect(await db.meshMessages.count()).toBe(1))
    chat.reset({ purge: true })
    await vi.waitFor(async () => expect(await db.meshMessages.count()).toBe(0))
    expect(await db.meshDialogs.count()).toBe(0)
    expect(chat.dialogs).toEqual([])
  })
})

describe('mesh rooms', () => {
  it('logs in to a room and keeps its posts in one room chat with their authors', async () => {
    Object.assign(MESH_SESSION_OPTIONS, { loginMinWaitMs: 150 })
    const room = new FakeRoomServer(air, { name: 'Кофейня', password: 'hello' })
    room.meet(alice)
    room.meet(bob)
    const conn = await connected()
    const chat = useMeshChatStore()
    const contact = conn.contacts.find((c) => c.publicKey === room.publicKey)!
    await expect(conn.loginRoom(room.publicKey, 'wrong')).rejects.toMatchObject({
      message: 'login_timeout',
    })
    expect(await conn.loginRoom(room.publicKey, 'hello')).toEqual({ isAdmin: false })
    expect(conn.rooms[room.publicKey]).toEqual({ isAdmin: false })
    const id = await chat.ensureRoomDialog(conn.self!.publicKey, contact)
    expect(id).toBe(`mesh:mc:${alice.publicKey.slice(0, 12)}:r:${room.publicKey.slice(0, 12)}`)

    // Боб пишет в комнату — у Алисы пост с именем Боба в чате комнаты.
    await bobSession.login(room.publicKey, 'hello')
    await bobSession.sendDirect(room.publicKey, 'всем привет', 1_750_000_900, () => {})
    await vi.waitFor(() =>
      expect(chat.dialogs.find((d) => d.id === id)?.lastText).toBe('Bob: всем привет')
    )
    await chat.openDialog(id)
    expect(chat.messengerMessages(id)[0]).toMatchObject({ text: 'всем привет', senderName: 'Bob' })
    expect(chat.textLimit(id)).toBe(156)

    // Алиса отвечает: комната подтверждает приём, Боб получает пост от Алисы.
    const bobInbox: string[] = []
    bobSession.on('message', (m) => bobInbox.push(`${m.senderName}: ${m.text}`))
    expect(await chat.send(id, 'и тебе')).toEqual({ ok: true })
    await vi.waitFor(() => expect(chat.messengerMessages(id)[1]!.status).toBe('delivered'))
    await vi.waitFor(() => expect(bobInbox).toEqual(['Alice: и тебе']))
    Object.assign(MESH_SESSION_OPTIONS, { loginMinWaitMs: undefined })
  })
})

import { once } from 'node:events'
import { createConnection, createServer } from 'node:net'
import { expect, it, vi } from 'vitest'
import { h } from './reticulum-fixture'
import { useMeshChatStore } from './mesh-chat-store'
import { CMD, DEFAULT_TCP_PORT, PUBLIC_CHANNEL_SECRET, PUSH } from '../meshcore/constants'
import {
  APP_TO_RADIO,
  encodeStreamFrame,
  frameLinkFromStream,
  RADIO_TO_APP,
  StreamDeframer,
} from '../meshcore/framing'
import { FakeAir, FakeCompanion, FakeRoomServer } from '../meshcore/testing/fake-companion'
import { MeshCoreSession } from '../meshcore/session'

// Exercise the Companion stream on loopback. Use an ephemeral port: 5000
// can already belong to another local service. No connection to an SDR.
it('drains the Companion TCP queue after channel interruption and lost wakeups', async () => {
  expect(DEFAULT_TCP_PORT).toBe(5000)
  expect(h.auth.address).toBeTruthy()
  const air = new FakeAir()
  const channels = [{ name: 'Public', secret: PUBLIC_CHANNEL_SECRET }]
  const local = new FakeCompanion(air, { name: 'Local', channels })
  const remote = new FakeCompanion(air, { name: 'Remote', channels })
  FakeCompanion.introduce(local, remote)
  const room = new FakeRoomServer(air, { name: 'Test room' })
  room.meet(local)
  room.meet(remote)
  let interrupt = true
  let suppressed = 0
  const server = createServer((socket) => {
    const parser = new StreamDeframer(APP_TO_RADIO)
    const detach = local.onFrameToApp((frame) => {
      if (frame[0] === PUSH.MSG_WAITING) {
        suppressed++
        return
      }
      socket.write(encodeStreamFrame(frame, RADIO_TO_APP))
    })
    socket.on('close', detach)
    socket.on('data', (chunk) => {
      if (typeof chunk === 'string') throw Error('expected binary Companion frames')
      for (const frame of parser.push(chunk)) {
        if (interrupt && frame[0] === CMD.GET_CHANNEL && frame[1] === 2) {
          interrupt = false
          socket.destroy()
          return
        }
        void local.receiveCommand(frame)
      }
    })
  })
  const chat = useMeshChatStore()
  const opts = { pollIntervalMs: 100, minAckWaitMs: 150, maxAckWaitMs: 350, busyRetryMs: 20 }
  const peer = await MeshCoreSession.open(remote.connect(), { ...opts, pollIntervalMs: 0 })
  const sessions: MeshCoreSession[] = []
  const writes: Promise<void>[] = []
  const marks: Record<string, number> = {}
  let origin: number | undefined
  function mark(name: string) {
    if (origin === undefined) return
    marks[name] ??= Math.round(performance.now() - origin)
  }
  async function connect() {
    const addr = server.address()
    if (!addr || typeof addr === 'string') throw Error('no loopback port')
    const client = createConnection(addr.port, '127.0.0.1')
    await once(client, 'connect')
    const session = MeshCoreSession.create(
      frameLinkFromStream({
        kind: 'tcp',
        label: 'Companion',
        write: (data) =>
          new Promise<void>((ok, fail) => client.write(data, (e) => (e ? fail(e) : ok()))),
        onData: (cb) => {
          client.on('data', cb)
          return () => client.off('data', cb)
        },
        onClose: (cb) => {
          const closed = () => cb('device_lost')
          client.on('close', closed)
          return () => client.off('close', closed)
        },
        close: async () => {
          client.destroy()
        },
      }),
      opts
    )
    sessions.push(session)
    session.on('channels', () => mark('channels'))
    session.on('message', (m) => {
      mark('packet')
      writes.push(
        chat.receive(m, session.self.publicKey).then(() => {
          if (chat.messengerDialogs.length) mark('list')
        })
      )
    })
    await session.start(() => mark('ready'))
    return session
  }
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    await peer.sendChannel(peer.channels[0]!, 'queued', 100)
    await expect(connect()).rejects.toThrow()
    expect(interrupt).toBe(false)
    origin = performance.now()
    const session = await connect()
    expect(session.contacts.has(remote.publicKey)).toBe(true)
    expect(session.channels[0]?.name).toBe('Public')
    const waitForCount = async (n: number) => {
      await vi.waitFor(
        async () => {
          await Promise.all(writes)
          expect(chat.messengerDialogs.reduce((sum, d) => sum + d.unreadCount, 0)).toBe(n)
        },
        { timeout: 5000 }
      )
    }
    await waitForCount(1)
    expect(Object.keys(marks)).toEqual(['ready', 'channels', 'packet', 'list'])
    expect(Object.values(marks)).toEqual(Object.values(marks).sort((a, b) => a - b))
    if (process.env.MESH_TIMING)
      process.stdout.write('Companion ms ' + JSON.stringify(marks) + '\n')
    await session.login(room.publicKey, '')
    await peer.login(room.publicKey, '')
    air.dropAcks = 1
    expect(await peer.sendDirect(local.publicKey, 'direct', 101, () => {})).toBe('delivered')
    await waitForCount(2)
    air.dropAcks = 1
    expect(await peer.sendDirect(room.publicKey, 'room', 102, () => {})).toBe('delivered')
    await waitForCount(3)
    await peer.sendChannel(peer.channels[0]!, 'poll', 103)
    await waitForCount(4)
    expect(suppressed).toBeGreaterThan(0)
    await session.close()
    await peer.sendChannel(peer.channels[0]!, 'back', 104)
    await connect()
    await waitForCount(5)
    expect(chat.dialogs).toHaveLength(3)
    for (const d of chat.dialogs) await chat.openDialog(d.id)
    expect(
      Object.values(chat.messages)
        .flat()
        .map((m) => m.text)
        .sort()
    ).toEqual(['back', 'direct', 'poll', 'queued', 'room'])
  } finally {
    for (const s of sessions) await s.close()
    await peer.close()
    server.close()
    await Promise.allSettled(writes)
    chat.reset()
  }
}, 30000)

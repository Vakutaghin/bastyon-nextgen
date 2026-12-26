// Research only. Local firmware simulators compare channel access and fan-out.
import { describe, expect, it, vi } from 'vitest'
import { meshSenderId } from '../ids'
import { randomChannelSecret } from '../meshcore/channels'
import { MAX_TEXT_LEN } from '../meshcore/constants'
import { MeshCoreSession, type SessionMessage } from '../meshcore/session'
import { FakeAir, FakeCompanion } from '../meshcore/testing/fake-companion'
import { randomPsk } from '../meshtastic/channels'
import { MAX_TEXT_BYTES } from '../meshtastic/constants'
import { MeshtasticSession, type MtIncoming, type MtSendUpdate } from '../meshtastic/session'
import { FakeMeshAir, FakeMeshtasticDevice } from '../meshtastic/testing/fake-device'
import { splitForMesh } from '../text'

describe('private radio channel as a group', () => {
  it('MeshCore: changing membership requires a new secret, and names are not identities', async () => {
    const air = new FakeAir()
    async function open(name: string) {
      const radio = new FakeCompanion(air, { name, maxChannels: 2 })
      const session = await MeshCoreSession.open(radio.connect(), { pollIntervalMs: 0 })
      const inbox: SessionMessage[] = []
      session.on('message', (m) => inbox.push(m))
      return { session, inbox, radio }
    }
    const a = await open('Alex')
    const b = await open('Bee')
    const c = await open('Alex')
    try {
      const v1 = randomChannelSecret()
      const first = await a.session.addChannel('Group', v1)
      await b.session.addChannel('Group', v1)
      expect(first.kind).toBe('private')
      await a.session.sendChannel(first, 'before', 100)
      await vi.waitFor(() => expect(b.inbox).toHaveLength(1))
      // Rotate on addition. Simulate a member receiving the new key late.
      const v2 = randomChannelSecret()
      const second = await a.session.addChannel('Group2', v2)
      await c.session.addChannel('Group2', v2)
      await a.session.sendChannel(second, 'partial', 101)
      await vi.waitFor(() => expect(c.inbox.map((m) => m.text)).toEqual(['partial']))
      expect(b.inbox).toHaveLength(1)
      await b.session.addChannel('Group2', v2)
      await a.session.sendChannel(second, 'all', 102)
      await vi.waitFor(() => expect(b.inbox).toHaveLength(2))
      await c.session.sendChannel(c.session.channels[0]!, 'same name', 103)
      await vi.waitFor(() => expect(b.inbox).toHaveLength(3))
      expect(a.radio.publicKey).not.toBe(c.radio.publicKey)
      expect(b.inbox.slice(1).map((m) => meshSenderId('meshcore', { name: m.senderName }))).toEqual(
        ['mesh:mc:n:Alex', 'mesh:mc:n:Alex']
      )
      // Removing a member from a list cannot revoke the secret they already have.
      await a.session.sendChannel(second, 'old key still works', 104)
      await vi.waitFor(() => expect(b.inbox).toHaveLength(4))
      const v3 = randomChannelSecret()
      await expect(a.session.addChannel('Group3', v3)).rejects.toThrow('channels_full')
      await a.session.removeChannel(first.index)
      const third = await a.session.addChannel('Group3', v3)
      await c.session.addChannel('Group3', v3)
      await a.session.removeChannel(second.index)
      await expect(a.session.sendChannel(second, 'stale', 105)).rejects.toThrow('channel_not_found')
      await a.session.sendChannel(third, 'after removal', 106)
      await vi.waitFor(() =>
        expect(c.inbox.map((m) => m.text)).toEqual([
          'partial',
          'all',
          'old key still works',
          'after removal',
        ])
      )
      expect(b.inbox.map((m) => m.text)).toEqual([
        'before',
        'all',
        'same name',
        'old key still works',
      ])
      expect(third.id).not.toBe(second.id)
      expect(splitForMesh('я'.repeat(256), a.session.channelTextLimit(MAX_TEXT_LEN))).toHaveLength(
        4
      )
    } finally {
      await Promise.all([a, b, c].map((r) => r.session.close()))
    }
  })

  it('Meshtastic: loss, full slots, safe refusal and rekey without the former member', async () => {
    const air = new FakeMeshAir()
    async function open(longName: string) {
      const device = new FakeMeshtasticDevice(air, { longName })
      const session = MeshtasticSession.create(device.connect(), {
        setClock: false,
        textSpacingMs: 0,
      })
      const inbox: MtIncoming[] = []
      session.on('message', (m) => inbox.push(m))
      await session.start()
      return { device, session, inbox }
    }
    const a = await open('A')
    const b = await open('B')
    const c = await open('C')
    try {
      const key = randomPsk()
      for (const r of [a, b, c]) expect(await r.session.addChannel('Group', key)).toBe(1)
      const changes: MtSendUpdate[] = []
      air.devices.delete(c.device)
      await a.session.sendText({ kind: 'channel', index: 1 }, 'partial', (u) => changes.push(u))
      await vi.waitFor(() => expect(b.inbox).toHaveLength(1))
      await vi.waitFor(() => expect(changes.some((u) => u.status === 'sent')).toBe(true))
      // In a channel, delivered means one relay heard it. C was out of range.
      await vi.waitFor(() => expect(changes.some((u) => u.status === 'delivered')).toBe(true))
      expect(c.inbox).toHaveLength(0)
      air.devices.add(c.device)
      for (let i = 2; i < 8; i++)
        expect(await a.session.addChannel('Other' + i, randomPsk())).toBe(i)
      const next = randomPsk()
      const oldIds = a.session.channels.map((ch) => ch.id)
      await expect(a.session.addChannel('Group2', next)).rejects.toThrow('channels_full')
      expect(a.session.channels.map((ch) => ch.id)).toEqual(oldIds)
      for (const r of [a, c]) {
        await r.session.removeChannel(1)
        expect(await r.session.addChannel('Group2', next)).toBe(1)
      }
      expect(a.session.channels[1]!.id).not.toBe(oldIds[1])
      await a.session.sendText({ kind: 'channel', index: 1 }, 'new key', (u) => changes.push(u))
      await vi.waitFor(() => expect(c.inbox.map((m) => m.text)).toEqual(['new key']))
      expect(b.inbox.map((m) => m.text)).toEqual(['partial'])
      expect(splitForMesh('я'.repeat(256), MAX_TEXT_BYTES)).toHaveLength(3)
    } finally {
      await Promise.all([a, b, c].map((r) => r.session.close()))
    }
  })
})

import { describe, expect, it, vi } from 'vitest'
import { FakeCompanion } from '../meshcore/testing/fake-companion'
import { frameLinkFromStream } from '../meshcore/framing'
import { MeshCoreSession } from '../meshcore/session'
import { FakeMeshAir, FakeMeshtasticDevice } from '../meshtastic/testing/fake-device'
import { packetLinkFromGatt, packetLinkFromStream } from '../meshtastic/framing'
import { MeshtasticSession } from '../meshtastic/session'
import { bleRadio, streamRadio } from './testing/fault-link'
import { openFrameLink, openPacketLink } from './open-link'
import { connectBle } from './platform'

vi.mock('./platform', () => ({ radioPlatform: () => 'android', connectBle: vi.fn() }))

function device(network: string) {
  return network === 'meshtastic'
    ? new FakeMeshtasticDevice(new FakeMeshAir(), { longName: 'Test' })
    : new FakeCompanion(null, { name: 'Test' })
}

for (const network of ['meshcore', 'meshtastic']) {
  describe(network, () => {
    it.each(['serial', 'tcp'] as const)(
      'drops a partial %s handshake and starts cleanly',
      async (kind) => {
        const radio = device(network)
        const start = (cut?: () => void) => {
          const stream = streamRadio(radio.connect(), kind, cut)
          return network === 'meshtastic'
            ? MeshtasticSession.create(packetLinkFromStream(stream), { setClock: false })
            : MeshCoreSession.create(frameLinkFromStream(stream))
        }
        const partial = start(() => radio.drop())
        await expect(partial.start()).rejects.toThrow()
        expect(partial.isClosed).toBe(true)
        await partial.close()
        const session = start()
        try {
          await session.start()
          expect(session.isClosed).toBe(false)
          radio.drop()
          expect(session.isClosed).toBe(true)
        } finally {
          await session.close()
        }
      }
    )

    it('waits for the system PIN, releases a rejected link and pairs again after a drop', async () => {
      const radio = device(network)
      const target = { transport: 'ble', id: 'test' } as const
      const start = async () =>
        network === 'meshtastic'
          ? MeshtasticSession.open(await openPacketLink(target), { setClock: false })
          : MeshCoreSession.open(await openFrameLink(target))
      const denied = bleRadio(radio.connect(), async () => {
        throw new Error('ble_unavailable')
      })
      const close = vi.spyOn(denied.link, 'close')
      vi.mocked(connectBle).mockResolvedValueOnce(denied.link)
      await expect(start()).rejects.toThrow('ble_unavailable')
      expect(close).toHaveBeenCalledTimes(1)
      for (let i = 0; i < 2; i++) {
        let accept!: () => void
        const pin = vi.fn(
          () =>
            new Promise<void>((resolve) => {
              accept = resolve
            })
        )
        const gatt = bleRadio(radio.connect(), pin)
        vi.mocked(connectBle).mockResolvedValueOnce(gatt.link)
        const before = radio.received.length
        const connected = start()
        await vi.waitFor(() => expect(pin).toHaveBeenCalledOnce())
        expect(radio.received).toHaveLength(before)
        accept()
        const session = await connected
        radio.drop()
        expect(session.isClosed).toBe(true)
        await session.close()
      }
    })
  })
}

it('reads a long BLE snapshot in full on both connections without extra notifications', async () => {
  const radio = new FakeMeshtasticDevice(new FakeMeshAir(), { longName: 'Test' })
  for (let n = 1; n <= 1200; n++) radio.hearOf(n)
  for (let i = 0; i < 2; i++) {
    const gatt = bleRadio(radio.connect())
    const session = MeshtasticSession.create(await packetLinkFromGatt(gatt.link), {
      setClock: false,
      configIdleMs: 600,
    })
    try {
      await session.start()
      expect([...radio.nodeDb.keys()].every((n) => session.node(n)?.num === n)).toBe(true)
      expect(gatt.reads()).toBeGreaterThan(1200)
      radio.drop()
      expect(session.isClosed).toBe(true)
    } finally {
      await session.close()
    }
  }
})

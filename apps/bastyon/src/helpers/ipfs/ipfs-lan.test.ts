import { describe, expect, it, vi } from 'vitest'
import { multiaddr } from '@multiformats/multiaddr'
import { denyDialMultiaddr, discoverLan } from './ipfs-lan'

const h = vi.hoisted(() => ({ discover: vi.fn() }))
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => 'android' },
  registerPlugin: () => ({ discover: h.discover }),
}))
vi.mock('./ipfs-route', () => ({
  requireIpfsRoute: (signal: AbortSignal) => signal.throwIfAborted(),
}))

const raw =
  '/ip4/192.168.2.42/udp/4001/webrtc-direct/certhash/uEiB6Vq2XOHimyDaHgAMGJWMspFzTejnEgTi9UdcJ6ukC3w/p2p/12D3KooWRHrGuJBqjGTSUnWTeiDzeg1TpZH9KscRsoacfR6Agcov'
describe('Wi-Fi discovery', () => {
  it('only the exact private endpoint is permitted for this transfer', async () => {
    const ctl = new AbortController()
    const route = new AbortController()
    const ma = multiaddr(raw)
    h.discover.mockResolvedValue({
      addresses: [
        raw,
        raw.replace('192.168.2.42', '127.0.0.1'),
        raw.replace('4001', '500'),
        raw + '/p2p-circuit',
      ],
    })
    expect(denyDialMultiaddr(ma)).toBe(true)
    const peers = await discoverLan(ctl.signal, route.signal)
    expect(peers.map(String)).toEqual([raw])
    expect(denyDialMultiaddr(ma)).toBe(false)
    expect(denyDialMultiaddr(multiaddr(raw.replace('4001', '4002')))).toBe(true)
    expect(denyDialMultiaddr(multiaddr('/ip4/1.1.1.1/tcp/80/ws'))).toBe(true)
    route.abort()
    expect(denyDialMultiaddr(ma)).toBe(true)
  })

  it('route change during discovery prevents late approval', async () => {
    const route = new AbortController()
    h.discover.mockImplementation(async () => {
      route.abort()
      return { addresses: [raw] }
    })
    await expect(discoverLan(new AbortController().signal, route.signal)).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(denyDialMultiaddr(multiaddr(raw))).toBe(true)
  })
})

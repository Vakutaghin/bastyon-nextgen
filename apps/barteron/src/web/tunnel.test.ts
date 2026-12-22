import { describe, expect, it, vi } from 'vitest'
import { createMockSdk } from '@nextgen/barteron/testing'
import { syncTunnel, tunnelFetch } from './tunnel'

function registration(script: string | null) {
  const worker = script ? ({ scriptURL: script } as ServiceWorker) : null
  return {
    active: worker,
    waiting: null,
    installing: null,
    unregister: vi.fn(async () => true),
  } as unknown as ServiceWorkerRegistration & { unregister: ReturnType<typeof vi.fn> }
}

describe('the Tor fetch tunnel at start', () => {
  it('Tor on: sdk.js registers the worker, nothing is removed', async () => {
    const sdk = createMockSdk()
    const register = vi.fn(async () => null)
    sdk.serviceWorker = { register }
    const getRegistrations = vi.fn(async () => [])
    await syncTunnel(sdk, true, { getRegistrations })
    expect(register).toHaveBeenCalledOnce()
    expect(getRegistrations).not.toHaveBeenCalled()
  })

  it('Tor off: the worker left from an earlier visit is removed, other workers stay', async () => {
    const sdk = createMockSdk()
    const register = vi.fn(async () => null)
    sdk.serviceWorker = { register }
    const tunnel = registration('https://barteron.club/miniapp-service-worker.js')
    const other = registration('https://barteron.club/other-worker.js')
    const empty = registration(null)
    await syncTunnel(sdk, false, { getRegistrations: async () => [tunnel, other, empty] })
    expect(register).not.toHaveBeenCalled()
    expect(tunnel.unregister).toHaveBeenCalledOnce()
    expect(other.unregister).not.toHaveBeenCalled()
    expect(empty.unregister).not.toHaveBeenCalled()
  })

  it('no service workers here, or the browser refuses: start goes on', async () => {
    const sdk = createMockSdk()
    await expect(syncTunnel(sdk, false, undefined)).resolves.toBeUndefined()
    await expect(
      syncTunnel(sdk, false, { getRegistrations: () => Promise.reject(new Error('SecurityError')) })
    ).resolves.toBeUndefined()
    sdk.serviceWorker = { register: () => Promise.reject(new Error('no')) }
    await expect(syncTunnel(sdk, true)).resolves.toBeUndefined()
  })
})

it('does not send resources to the network without a controlling v2 tunnel', async () => {
  const outgoing = vi.fn(async () => Response.json({}))
  vi.stubGlobal('fetch', outgoing)
  const resource = tunnelFetch()
  const url = 'https://tile.openstreetmap.org/1/1/1.png'
  const sw = { controller: null as ServiceWorker | null }
  vi.stubGlobal('navigator', { serviceWorker: sw })
  try {
    await expect(resource(url)).rejects.toThrow('tunnel_unavailable')
    let accepted = false
    sw.controller = {
      scriptURL: 'https://barteron.club/miniapp-service-worker.js',
      postMessage(_m: unknown, ports: MessagePort[]) {
        ports[0]!.postMessage(accepted ? 'MARKET_TUNNEL_V2' : 'old')
        ports[0]!.close()
      },
    } as unknown as ServiceWorker
    await expect(resource(url)).rejects.toThrow('tunnel_unavailable')
    expect(outgoing).not.toHaveBeenCalled()
    accepted = true
    await expect(resource(url)).resolves.toHaveProperty('ok', true)
    sw.controller = null
    await expect(resource(url)).rejects.toThrow('tunnel_unavailable')
    expect(outgoing).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('discards an old controller response and checks the new page before retrying', async () => {
  const outgoing = vi.fn(async () => Response.json({}))
  vi.stubGlobal('fetch', outgoing)
  let first!: MessagePort
  const worker = (reply: (port: MessagePort) => void) =>
    ({
      scriptURL: 'https://market.test/miniapp-service-worker.js',
      postMessage(_message: unknown, ports: MessagePort[]) {
        reply(ports[0]!)
      },
    }) as unknown as ServiceWorker
  const sw = {
    controller: worker((port) => {
      first = port
    }),
  }
  vi.stubGlobal('navigator', { serviceWorker: sw })
  const url = 'https://tile.openstreetmap.org/1/1/1.png'
  try {
    const request = tunnelFetch()(url)
    await vi.waitFor(() => expect(first).toBeDefined())
    sw.controller = worker((port) => {
      port.postMessage('MARKET_TUNNEL_V2')
      port.close()
    })
    first.postMessage('MARKET_TUNNEL_V2')
    first.close()
    await expect(request).rejects.toThrow('tunnel_unavailable')
    expect(outgoing).not.toHaveBeenCalled()
    await expect(tunnelFetch()(url)).resolves.toHaveProperty('ok', true)
    expect(outgoing).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
  }
})

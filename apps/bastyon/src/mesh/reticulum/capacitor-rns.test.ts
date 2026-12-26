// Узел Reticulum на Android через плагин MeshRns: те же вызовы, что у команд
// десктопа, события — потоком `rns`, отказ плагина — кодом, как у десктопа.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const listeners: Array<(ev: unknown) => void> = []
  const plugin = {
    requestNotifications: vi.fn(async () => ({ enabled: true })),
    setNotice: vi.fn(async () => {}),
    start: vi.fn(async (_o: unknown) => ({
      address: 'aa'.repeat(16),
      identityHash: 'bb'.repeat(16),
    })),
    stop: vi.fn(async () => {}),
    sync: vi.fn(),
    syncConfirmed: vi.fn(),
    stored: vi.fn(),
    send: vi.fn(async (_o: unknown) => ({ id: 'm1' })),
    page: vi.fn(async (_o: unknown): Promise<{ content: string; binary: boolean }> => {
      throw Object.assign(new Error('rns_timeout: no answer'), { code: 'rns_timeout' })
    }),
    download: vi.fn(async (_o: unknown) => ({ kind: 'saved', name: 'map.png', size: 3 })),
    addListener: vi.fn(async (_e: string, cb: (ev: unknown) => void) => {
      listeners.push(cb)
      return {
        remove: vi.fn(async () => {
          listeners.splice(listeners.indexOf(cb), 1)
        }),
      }
    }),
  }
  return { plugin, listeners }
})

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => 'android', isPluginAvailable: () => true },
  registerPlugin: () => h.plugin,
}))
vi.mock('@capacitor/app', () => ({
  App: {
    getState: async () => ({ isActive: true }),
    addListener: vi.fn(async () => ({ remove: vi.fn() })),
  },
}))
vi.mock('@/i18n', () => ({ t: (key: string) => key }))

import { download, page, send, start, stop, stored, syncConfirmed } from './capacitor-rns'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('capacitor-rns', () => {
  it('starts with the options as JSON-friendly data and passes events on', async () => {
    const events: unknown[] = []
    const started = await start(
      {
        identity: new Uint8Array([1, 2, 3]),
        displayName: 'Алиса',
        interfaces: [
          { kind: 'tcp', host: 'hub.example', port: 4242 },
          { kind: 'modem', host: '192.168.1.6', port: 4242 },
          { kind: 'server', host: '192.168.1.5', port: 4242 },
        ],
        propagationNode: null,
      },
      (ev) => events.push(ev)
    )
    expect(started.address).toBe('aa'.repeat(16))
    expect(h.plugin.setNotice).toHaveBeenCalledWith({
      title: 'mesh.android.rnsServiceTitle',
      text: 'mesh.android.rnsServiceText',
      channel: 'mesh.android.serviceChannel',
    })
    expect(h.plugin.start).toHaveBeenCalledWith({
      options: {
        identity: [1, 2, 3],
        displayName: 'Алиса',
        interfaces: [
          { kind: 'tcp', host: 'hub.example', port: 4242 },
          { kind: 'modem', host: '192.168.1.6', port: 4242 },
          { kind: 'server', host: '192.168.1.5', port: 4242 },
        ],
        propagationNode: null,
      },
    })
    h.listeners.forEach((cb) => cb({ kind: 'interface', name: 'hub.example:4242', online: true }))
    expect(events).toEqual([{ kind: 'interface', name: 'hub.example:4242', online: true }])

    // Повторный старт не удваивает события.
    await start(
      { identity: new Uint8Array(64), displayName: '', interfaces: [], propagationNode: null },
      () => {}
    )
    expect(h.plugin.requestNotifications).toHaveBeenCalledTimes(1)
    expect(h.listeners).toHaveLength(1)
    await stop()
    expect(h.listeners).toHaveLength(0)
  })

  it('sends and reports the plugin refusal by code', async () => {
    expect(await send('cc'.repeat(16), 'привет', 'auto', '')).toEqual({ id: 'm1' })
    expect(h.plugin.send).toHaveBeenCalledWith({
      to: 'cc'.repeat(16),
      content: 'привет',
      title: '',
      method: 'auto',
      attachments: [],
    })
    await expect(page('dd'.repeat(16), '/page/index.mu', {})).rejects.toMatchObject({
      code: 'rns_timeout',
    })
  })

  it('never falls back to sync when the plugin or JNI is too old', async () => {
    const receipt = 'ab'.repeat(32)
    await syncConfirmed(9)
    await stored(receipt)
    expect(h.plugin.syncConfirmed).toHaveBeenCalledWith({ request: 9 })
    expect(h.plugin.stored).toHaveBeenCalledWith({ receipt })
    h.plugin.syncConfirmed.mockRejectedValueOnce(
      Object.assign(new Error('Missing method'), { code: 'UNIMPLEMENTED' })
    )
    await expect(syncConfirmed(10)).rejects.toMatchObject({ code: 'rns_update_required' })
    h.plugin.stored.mockRejectedValueOnce(new Error('rns_update_required'))
    await expect(stored(receipt)).rejects.toMatchObject({ code: 'rns_update_required' })
    h.plugin.syncConfirmed.mockRejectedValueOnce(new Error('rns_not_running'))
    await expect(syncConfirmed(11)).rejects.toMatchObject({ code: 'rns_not_running' })
    expect(h.plugin.sync).not.toHaveBeenCalled()
  })

  it('downloads a NomadNet file through the plugin', async () => {
    expect(await download('dd'.repeat(16), '/file/map.png')).toEqual({
      kind: 'saved',
      name: 'map.png',
      size: 3,
    })
    expect(h.plugin.download).toHaveBeenCalledWith({ node: 'dd'.repeat(16), path: '/file/map.png' })
  })
})

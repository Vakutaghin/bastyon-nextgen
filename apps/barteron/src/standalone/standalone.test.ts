import { useUiStore, useSessionStore } from '@nextgen/barteron/ui'
import { connect, nativeDialog } from '../connect'
import { openUrl } from '@tauri-apps/plugin-opener'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { bastyonAppLink } from '@nextgen/barteron/identity'
import { copyText } from '@nextgen/barteron/clipboard'
import { createStandaloneSdk } from './index'
import { createGuestRpc } from './rpc'

vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: vi.fn().mockResolvedValue(undefined) }))

vi.mock('@nextgen/barteron/clipboard', () => ({ copyText: vi.fn().mockResolvedValue(true) }))

describe('desktop guest', () => {
  it('shares a public link and opens support without handing off to the browser', async () => {
    setActivePinia(createPinia())
    const sdk = createStandaloneSdk()
    await sdk.helpers.share({ path: 'barter/example' })
    expect(copyText).toHaveBeenCalledWith(bastyonAppLink('barter/example'))
    await expect(sdk.helpers.complain({})).rejects.toThrow('invalid_entity')
    await sdk.helpers.complain({ entityTxid: 'ab'.repeat(32) })
    expect(useUiStore().reportId).toBe('ab'.repeat(32))
    expect(useUiStore().dialog).toBe('support')
    expect(openUrl).not.toHaveBeenCalled()
  })
  it('starts without the host or mock and opens a cancellable local prompt', async () => {
    vi.stubEnv('MODE', 'tauri')
    setActivePinia(createPinia())
    const session = useSessionStore()
    const loadScript = vi.fn()
    const createMock = vi.fn()
    await session.start(() =>
      connect({ sdkHost: 'bastyon.com', allowMock: true, createMock, loadScript })
    )
    expect(session.status).toBe('ready')
    expect(session.mode).toBe('standalone')
    expect(session.onlineMaps).toBe(true)
    expect(loadScript).not.toHaveBeenCalled()
    expect(createMock).not.toHaveBeenCalled()
    const attempt = session.ensureSignedIn()
    expect(nativeDialog.value!.open.value).toBe(true)
    nativeDialog.value!.close()
    expect(await attempt).toBe(false)
    expect(openUrl).not.toHaveBeenCalled()
    expect(session.account).toBe('guest')
    expect(session.address).toBeNull()
  })

  it('does not send transactions or sign messages', async () => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    const sdk = createStandaloneSdk()
    await expect(sdk.barteron.offer({})).rejects.toThrow('not_authenticated')
    await expect(sdk.payment({})).rejects.toThrow('standalone_unavailable')
    await expect(sdk.sign('test')).rejects.toThrow('not_authenticated')
    await expect(sdk.rpc('sendrawtransaction', [], {})).rejects.toThrow('unsupported_guest_rpc')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('unwraps data and remembers a working proxy after a network failure', async () => {
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({ result: 'success', data: [{ hash: 'example' }] }))
      .mockResolvedValueOnce(Response.json({ result: 'success', data: [] }))
    vi.stubGlobal('fetch', fetcher)
    const rpc = createGuestRpc()
    expect(await rpc('getbarteronfeed', [{ pageSize: 1 }])).toEqual([{ hash: 'example' }])
    expect(await rpc('getbarteronfeed', [])).toEqual([])
    expect(fetcher.mock.calls[1]![0]).not.toBe(fetcher.mock.calls[0]![0])
    expect(fetcher.mock.calls[2]![0]).toBe(fetcher.mock.calls[1]![0])
    expect(JSON.parse(fetcher.mock.calls[1]![1].body)).toEqual({
      method: 'getbarteronfeed',
      parameters: [{ pageSize: 1 }],
      options: { auth: false },
    })
  })

  it('does not turn failed reads into an empty feed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ result: 'error' }))
    )
    await expect(createGuestRpc()('getbarteronfeed', [])).rejects.toThrow('All RPC servers failed')
  })
})

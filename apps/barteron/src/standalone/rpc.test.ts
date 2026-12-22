import { describe, expect, it, vi } from 'vitest'
import { coerceParams, publicRead, rpcData, PUBLIC_METHODS } from '@nextgen/pocketnet/network'
import { createGuestRpc, proxies } from './rpc'

describe('Pocketnet reads', () => {
  it('tries all seven servers including 6 and returns to a recovered server on the next read', async () => {
    let available = '6.pocketnet.app'
    const fetcher = vi.fn(async (url: string) => {
      if (new URL(url).hostname !== available) throw new Error('offline')
      return Response.json({ result: 'success', data: [available] })
    })
    vi.stubGlobal('fetch', fetcher)
    const rpc = createGuestRpc()
    expect(proxies).toHaveLength(7)
    expect(await rpc('getbarteronfeed', [{}])).toEqual([available])
    expect(new Set(fetcher.mock.calls.map(([url]) => new URL(url).hostname)).size).toBe(7)
    available = '1.pocketnet.app'
    expect(await rpc('getbarteronfeed', [{}])).toEqual([available])
    expect(rpc.host()).toBe(available)
    expect(fetcher).toHaveBeenCalledTimes(9)
  })
  it('does not repeat a logic error or an aborted request', async () => {
    const fetcher = vi.fn(async () => Response.json({ error: { code: 18 } }, { status: 500 }))
    vi.stubGlobal('fetch', fetcher)
    const controller = new AbortController()
    const read = createGuestRpc(controller.signal)
    await expect(read('getuseraddress', ['demo'])).rejects.toMatchObject({ code: 18 })
    fetcher.mockImplementationOnce(async () => {
      controller.abort()
      return Response.json({ result: 'success', data: ['late'] })
    })
    await expect(read('getuseraddress', ['demo'])).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
  it('retries an incomplete envelope instead of treating it as account data', async () => {
    const fetcher = vi.fn(async () => Response.json({ result: 'success' }))
    vi.stubGlobal('fetch', fetcher)
    await expect(createGuestRpc()('getuseraddress', ['Example'])).rejects.toThrow(
      'All RPC servers failed'
    )
    expect(fetcher).toHaveBeenCalledTimes(proxies.length)
  })
  it('times out stalled JSON and moves to the next proxy', async () => {
    vi.useFakeTimers()
    try {
      const fetcher = vi
        .fn()
        .mockImplementationOnce(async (_url: string, init: RequestInit) => ({
          ok: true,
          json: () =>
            new Promise((_, reject) =>
              init.signal!.addEventListener('abort', () => reject(new Error('aborted')))
            ),
        }))
        .mockResolvedValueOnce(Response.json({ data: [] }))
      vi.stubGlobal('fetch', fetcher)
      const pending = createGuestRpc()('getbarteronfeed', [{}])
      await vi.advanceTimersByTimeAsync(10_001)
      await expect(pending).resolves.toEqual([])
      expect(fetcher).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
  it('sends the same catalog arguments through either adapter and the direct node', async () => {
    const fixtures: Record<string, unknown[]> = {
      getbarteronfeed: [{ pageStart: 1, pageSize: 10, tags: [1006] }],
      getbarterongroups: [{ locationGroup: 5 }],
      getbarterondeals: [{ myTags: [1], theirTags: [2] }],
      getbarteroncomplexdeals: [{ myTag: 1, theirTags: [2] }],
      getbarteronoffersbyaddress: ['PDemo'],
      getbarteronoffersbyroottxhashes: [['a'.repeat(64)]],
      getbarteronoffersdetails: [{ offerIds: ['a'.repeat(64)] }],
      getbarteronaccounts: [['PDemo']],
      getuserprofile: [['PDemo'], '1'],
      getnodeinfo: [],
    }
    const read = createGuestRpc()
    for (const [method, params] of Object.entries(fixtures)) {
      const raw = { result: 'success', data: [{ method }] }
      const fetcher = vi.fn(async (_url: string, _init: RequestInit) => Response.json(raw))
      vi.stubGlobal('fetch', fetcher)
      expect(await read(method, params)).toEqual(rpcData(raw))
      expect(PUBLIC_METHODS.has(method)).toBe(true)
      expect(coerceParams(method, params)).toEqual(params)
      expect(JSON.parse(String(fetcher.mock.calls[0]![1].body))).toEqual(
        publicRead(method, params, 'catalog')
      )
    }
  })
})

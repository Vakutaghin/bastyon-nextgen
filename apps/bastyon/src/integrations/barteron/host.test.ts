import { expect, it, vi } from 'vitest'
import { rpcCall, appFetch } from '@/helpers/api/request'
import { createMarketHost } from './host'
import { prefix, marketPath } from './navigation'

vi.mock('@/helpers/api/request', () => ({ rpcCall: vi.fn(), appFetch: vi.fn() }))

it('guest can only read public data and cannot see late responses', async () => {
  const controller = new AbortController()
  const { host } = createMarketHost(controller.signal, vi.fn())
  await expect(host.permissions.check({ permission: 'account' })).resolves.toBe(false)
  await expect(host.get.account()).rejects.toThrow('read_only')
  await expect(host.rpc('sendrawtransaction', [], {})).rejects.toThrow('read_only')
  await expect(host.rpc('getbarteronaccounts', ['address'], {})).rejects.toThrow(
    'invalid_rpc_parameters'
  )
  expect(host.localAccount).toBeUndefined()
  await expect(host.helpers.registration()).rejects.toThrow('read_only')
  await expect(host.rpc('getrawtransaction', ['aa'.repeat(32)], {})).rejects.toThrow('read_only')
  await expect(host.payment({})).rejects.toThrow('read_only')
  expect(rpcCall).not.toHaveBeenCalled()
  vi.mocked(rpcCall).mockResolvedValueOnce([{}])
  const data = host.rpc('getbarteronfeed', [], { auth: true })
  controller.abort()
  await expect(data).rejects.toMatchObject({ name: 'AbortError' })
  expect(rpcCall).toHaveBeenCalledWith(
    { method: 'getbarteronfeed', parameters: [], options: { auth: false } },
    { signal: controller.signal }
  )
})

it.each([
  '/',
  '/index.html',
  '/category/1006',
  '/category/search/map',
  '/nearby',
  '/barter/ab',
  '/barter/edit',
  '/barter/create/ab',
  '/barter/draft?preview=1',
  '/profile/test#favorites',
  '/barter/exchange/id',
  '/barter/search?a=1&a=2',
  '/barter/safedeal',
  '/barter/moderation',
  '/about',
  '/help',
])('keeps raw %s', (path) => {
  expect(marketPath(prefix + path)).toBe(path)
})

it('routes media and rates through the host without extra headers or redirects', async () => {
  const { transport } = createMarketHost(new AbortController().signal, vi.fn())
  vi.mocked(appFetch).mockResolvedValueOnce(Response.json({ ok: true }))
  const url = 'https://api.nbrb.by/exrates/rates/USD?parammode=2'
  const reply = await transport(url, { credentials: 'include', headers: { 'X-Extra': 'demo' } })
  expect(await reply.json()).toEqual({ ok: true })
  expect(appFetch).toHaveBeenCalledWith(
    url,
    expect.objectContaining({ credentials: 'omit', redirect: 'manual', maxRedirections: 0 })
  )
  expect(vi.mocked(appFetch).mock.calls[0]![1]?.headers).toBeUndefined()
  vi.mocked(appFetch).mockResolvedValueOnce(new Response(null, { status: 302 }))
  await expect(transport('https://tile.openstreetmap.org/0/0/0.png')).rejects.toThrow(
    'redirect_blocked'
  )
  for (const other of [
    'https://other.invalid/i/pic.png',
    'http://peertube42.pocketnet.app/images/photo.jpg',
    'https://api.coingecko.com/api/v3/other',
    'https://tile.openstreetmap.org/0/0/0.png?other=1',
    'https://nominatim.openstreetmap.org/reverse?lat=91',
    'https://p2p.back.pocketnet.app/barteron/survey/check',
  ]) {
    await expect(transport(other)).rejects.toThrow('read_only')
  }
  await expect(transport(url, { method: 'POST' })).rejects.toThrow('read_only')
  expect(appFetch).toHaveBeenCalledTimes(2)
})
it('cancels in-flight media after headers and rejects queued reads after exit', async () => {
  const controller = new AbortController()
  const { transport } = createMarketHost(controller.signal, vi.fn())
  const url = 'https://pocketnet.app:8092/i/demo.jpg'
  const response = Response.json({})
  const body = vi.spyOn(response, 'blob').mockImplementation(async () => {
    controller.abort()
    return new Blob()
  })
  vi.mocked(appFetch).mockResolvedValueOnce(response)
  await expect(transport(url)).rejects.toMatchObject({ name: 'AbortError' })
  expect(body).toHaveBeenCalledOnce()
  await expect(transport(url)).rejects.toMatchObject({ name: 'AbortError' })
  const calls = vi.mocked(appFetch).mock.calls
  expect(calls[calls.length - 1]![1]?.signal?.aborted).toBe(true)
})

it('account access alone never opens Matrix, and revocation stops all chat methods', async () => {
  const { signal } = new AbortController()
  let granted = false
  const { host } = createMarketHost(signal, vi.fn(), {
    signal,
    owner: 'Buyer',
    check: (permission) => permission === 'account' || (permission === 'chat' && granted),
    request: async () => false,
  })
  await expect(host.get.appinfo()).resolves.toMatchObject({
    directChats: true,
    groupChats: true,
    transactionsApiVersion: 7,
  })
  await expect(host.chat.getOrCreateRoom({ users: ['Seller'] })).rejects.toThrow(
    'permission_denied'
  )
  granted = true
  await expect(host.permissions.check({ permission: 'chat' })).resolves.toBe(true)
  granted = false
  await expect(host.chat.send({ roomid: '!private', content: 'hi' })).rejects.toThrow(
    'permission_denied'
  )
  await expect(host.chat.openRoom('!private')).rejects.toThrow('permission_denied')
})

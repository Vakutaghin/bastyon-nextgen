import { resetConnectionRouteForTests, resetRoute, recheck } from './connection-route'
import { connectionState } from './connection-state'
import { resetDirectNodesForTests } from './node-pool'
import { forgetProxyHealth } from '../node-selector'
import { forgetProbes } from '../reachability'

import { afterEach, beforeEach, it, vi, expect } from 'vitest'
import { getByPRC } from '../request'
import { directNodes, learnNodes } from '../direct-nodes/node-pool'
import { queryClient } from '@/query-client'

const h = vi.hoisted(() => ({ http: vi.fn(), node: vi.fn(), route: vi.fn() }))
vi.mock('../fetch-strategies', () => ({
  appFetch: h.http,
  matrixFetch: vi.fn(),
  getTauriFetch: vi.fn(),
}))
vi.mock('../direct-nodes/native-link', async (orig) => ({
  ...(await orig<typeof import('../direct-nodes/native-link')>()),
  isNodeLinkAvailable: () => true,
  nodeLinkRequest: h.node,
}))
vi.mock('@/helpers/tor/tor-gate', async (orig) => ({
  ...(await orig<typeof import('@/helpers/tor/tor-gate')>()),
  torRoute: h.route,
  torRoutingMode: h.route,
}))

function silent(signal: AbortSignal) {
  return new Promise((_, reject) => {
    const cancel = () => reject(new DOMException('Cancelled', 'AbortError'))
    if (signal.aborted) cancel()
    else signal.addEventListener('abort', cancel, { once: true })
  })
}

const info = { chain: 'main', lastblock: { height: 100, hash: 'b'.repeat(64) } }
const ok = () => new Response(JSON.stringify({ result: 'success', data: info }))
const read = () => getByPRC({ method: 'getnodeinfo', parameters: [] })
function goodNode(req: { body: string }) {
  const result = JSON.parse(req.body).method === 'getpeerinfo' ? [] : info
  return { status: 200, body: JSON.stringify({ result }), fingerprint: 'a'.repeat(64) }
}
beforeEach(() => {
  vi.useFakeTimers()
  h.route.mockResolvedValue('direct')
  h.node.mockImplementation(goodNode)
  h.http.mockImplementation(async (url, opts) =>
    url.endsWith('/ping') ? new Response('ok') : silent(opts.signal)
  )
})
afterEach(() => {
  queryClient.clear()
  forgetProbes()
  forgetProxyHealth()
  resetDirectNodesForTests()
  resetConnectionRouteForTests()
  vi.resetAllMocks()
  vi.useRealTimers()
})

it.each(['direct', 'tor'])(
  'uses only the selected transport for standby nodes (%s)',
  async (route) => {
    h.route.mockResolvedValue(route)
    const result = read()
    await vi.advanceTimersByTimeAsync(route === 'tor' ? 14001 : 4001)
    await expect(result).resolves.toMatchObject({ data: info })
    expect(h.node).toHaveBeenCalled()
    for (const [req] of h.node.mock.calls) expect(req.requireTor).toBe(route === 'tor')
    expect(connectionState.route).toBe('direct')
    h.http.mockImplementation(async () => new Response('<html>'))
    await recheck()
    expect(connectionState.route).toBe('direct')
    h.http.mockImplementation(async () => ok())
    await recheck()
    expect(connectionState.route).toBe('proxy')
  }
)

it.each([
  ['tor', 45000],
  ['direct', 15000],
] as const)('bounds a stalled query including retries (%s)', async (route, ms) => {
  h.route.mockResolvedValue(route)
  h.node.mockImplementation((req) => silent(req.signal))
  const start = Date.now()
  const query = queryClient
    .fetchQuery({ queryKey: ['stall'], queryFn: read })
    .catch((e) => ({ name: e.name, ms: Date.now() - start }))
  await vi.advanceTimersByTimeAsync(100000)
  expect(await query).toEqual({ name: 'ReadDeadlineError', ms })
})

it('does not wait for hundreds of silent peers', async () => {
  learnNodes(
    Array.from({ length: 300 }, (_, i) => '198.51.' + Math.floor(i / 250) + '.' + ((i % 250) + 1)),
    'proxy'
  )
  h.node.mockImplementation((req) => silent(req.signal)).mockImplementationOnce(goodNode)
  const first = directNodes(true)
  const full = directNodes()
  await vi.advanceTimersByTimeAsync(1)
  expect(await first).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(8500)
  expect(await full).toEqual(await first)
  expect(h.node.mock.calls.length).toBeLessThan(20)
})

it('detaches a cancelled reader from shared selection immediately', async () => {
  h.http.mockImplementation((_url, opts) => silent(opts.signal))
  const c = new AbortController()
  const start = Date.now()
  const result = getByPRC({ method: 'getnodeinfo', parameters: [] }, { signal: c.signal }).catch(
    (e) => [e.name, Date.now() - start]
  )
  await vi.advanceTimersByTimeAsync(100)
  c.abort()
  await expect(result).resolves.toEqual(['AbortError', 100])
  expect(h.node).not.toHaveBeenCalled()
})

it.each([401, 403, 429])('stops after HTTP %i', async (status) => {
  h.http.mockImplementation(async (url) =>
    url.endsWith('/ping') ? ok() : new Response('denied', { status })
  )
  await expect(read()).rejects.toMatchObject({ httpStatus: status })
  expect(h.http.mock.calls.filter(([url]) => !url.endsWith('/ping'))).toHaveLength(1)
  expect(h.node).not.toHaveBeenCalled()
})

it('does not replay noFailover operations', async () => {
  h.http.mockImplementation(async (url) =>
    url.endsWith('/ping') ? ok() : new Response('{}', { status: 503 })
  )
  await expect(
    getByPRC({ method: 'getnodeinfo', parameters: [], options: { noFailover: true } })
  ).rejects.toBeDefined()
  expect(h.http.mock.calls.filter(([url]) => !url.endsWith('/ping'))).toHaveLength(1)
  expect(h.node).not.toHaveBeenCalled()
})

it('recovers both ways within the read', async () => {
  h.http.mockImplementation(async (url) =>
    url.endsWith('/ping') ? ok() : new Response('{}', { status: 503 })
  )
  const first = read()
  await vi.advanceTimersByTimeAsync(5000)
  await expect(first).resolves.toMatchObject({ data: info })
  expect(connectionState.route).toBe('direct')
  h.node.mockRejectedValue(new Error('offline'))
  h.http.mockImplementation(async () => ok())
  const second = read()
  await vi.advanceTimersByTimeAsync(10000)
  await expect(second).resolves.toMatchObject({ data: info })
  expect(connectionState.route).toBe('proxy')
})

it('never sends wallet or write operations through Tor node failover', async () => {
  h.route.mockResolvedValue('tor')
  await Promise.all([vi.advanceTimersByTimeAsync(14001), read()])
  expect(connectionState.route).toBe('direct')
  h.node.mockClear()
  h.http.mockImplementation(async () => ok())
  await getByPRC({ method: 'txunspent', parameters: [[], 1] })
  await getByPRC({ method: 'sendrawtransaction', parameters: ['mock'] })
  expect(h.node).not.toHaveBeenCalled()
})
it('does not retry 429 and preserves Retry-After', async () => {
  h.http.mockImplementation(async (url) =>
    url.endsWith('/ping')
      ? ok()
      : new Response('{"error":"busy"}', { status: 429, headers: { 'Retry-After': '30' } })
  )
  await expect(read()).rejects.toMatchObject({ httpStatus: 429, retryAfter: '30' })
})
it('keeps a slow working route when no reserve answers', async () => {
  h.http.mockImplementation(async (url) =>
    url.endsWith('/ping') ? ok() : new Promise((resolve) => setTimeout(() => resolve(ok()), 6000))
  )
  h.node.mockImplementation((req) => silent(req.signal))
  const pending = read()
  await vi.advanceTimersByTimeAsync(6001)
  await expect(pending).resolves.toMatchObject({ data: info })
  expect(connectionState.route).toBe('proxy')
})

it('discards a late probe after the network changes', async () => {
  let release!: () => void
  const wait = new Promise<void>((resolve) => {
    release = resolve
  })
  h.http.mockImplementation(async () => {
    await wait
    return ok()
  })
  const pending = read().catch((e) => e.name)
  await vi.advanceTimersByTimeAsync(50)
  resetRoute()
  forgetProxyHealth()
  await expect(pending).resolves.toBe('AbortError')
  release()
  await vi.advanceTimersByTimeAsync(5)
  expect(connectionState.route).toBeNull()
  expect(h.node).not.toHaveBeenCalled()
})

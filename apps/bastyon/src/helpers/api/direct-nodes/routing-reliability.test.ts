import servers from '@nextgen/pocketnet/servers'
import { resetConnectionRouteForTests, resetRoute, recheck } from './connection-route'
import { connectionState } from './connection-state'
import { resetDirectNodesForTests } from './node-pool'
import { forgetProxyHealth } from '../node-selector'
import { forgetProbes } from '../reachability'

import { afterEach, beforeEach, it, vi, expect } from 'vitest'
import { getByPRC } from '../request'
import {
  directNodes,
  learnNodes,
  refreshDirectNodes,
  markNodeDead,
} from '../direct-nodes/node-pool'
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

it('finds the last seed behind silent proxies, stale hints and silent peers', async () => {
  const seeds = servers.servers.production.nodes.seeds
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.999999)
  const good = Array.from({ length: 5 }, (_, i) => '198.51.' + i + '.1')
  localStorage.setItem('bastyon_direct_nodes', JSON.stringify({ good, goodAt: Date.now() }))
  learnNodes(
    Array.from({ length: 300 }, (_, i) => '203.0.' + Math.floor(i / 250) + '.' + ((i % 250) + 1)),
    'proxy'
  )
  h.http.mockImplementation((_url, opts) => silent(opts.signal))
  h.node.mockImplementation((req) =>
    req.host === seeds[seeds.length - 1] ? goodNode(req) : silent(req.signal)
  )
  try {
    const response = read()
    await vi.advanceTimersByTimeAsync(1199)
    expect(h.node).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(7200)
    expect(connectionState.answered).toBe(1)
    expect(connectionState.reason).toBe('proxySlow')
    expect(connectionState.firstMs).toBeLessThanOrEqual(7000)
    expect(h.node.mock.calls.slice(0, seeds.length + good.length).map(([req]) => req.host)).toEqual(
      [...good, ...seeds]
    )
    await expect(response).resolves.toMatchObject({ data: info })
  } finally {
    random.mockRestore()
  }
})

it('revalidates independent Tor and direct preferences and expires stale hints', async () => {
  const direct = '203.0.113.41'
  const tor = '203.0.114.42'
  const key = 'bastyon_direct_nodes'
  localStorage.setItem(
    key,
    JSON.stringify({ good: [direct], goodAt: Date.now(), torGood: [tor], torGoodAt: Date.now() })
  )
  for (const [mode, host] of [
    ['tor', tor],
    ['direct', direct],
  ]) {
    refreshDirectNodes()
    h.route.mockResolvedValue(mode)
    h.node.mockClear()
    await directNodes()
    expect(h.node.mock.calls[0]?.[0]).toMatchObject({ host, requireTor: mode === 'tor' })
    expect(h.node.mock.calls.some(([req]) => req.host === (mode === 'tor' ? direct : tor))).toBe(
      false
    )
  }
  expect(JSON.parse(localStorage.getItem(key)!).torGood).toContain(tor)
  markNodeDead(direct)
  expect(JSON.parse(localStorage.getItem(key)!).good).not.toContain(direct)
  refreshDirectNodes()
  h.route.mockResolvedValue('tor')
  h.node.mockClear()
  vi.setSystemTime(Date.now() + 86400001)
  await directNodes()
  expect(h.node.mock.calls.some(([req]) => req.host === tor)).toBe(false)
})

it('keeps the Tor probe limit and reaches the ninth candidate over Tor only', async () => {
  h.route.mockResolvedValue('tor')
  h.http.mockImplementation((_url, opts) => silent(opts.signal))
  let active = 0
  let maximum = 0
  const hosts = new Set<string>()
  h.node.mockImplementation(async (req) => {
    hosts.add(req.host)
    if (hosts.size === 9) return goodNode(req)
    maximum = Math.max(maximum, ++active)
    try {
      return await silent(req.signal)
    } finally {
      active--
    }
  })
  const pending = read()
  await vi.advanceTimersByTimeAsync(4999)
  expect(h.node).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(12500)
  expect(hosts.size).toBe(9)
  expect(connectionState.probes).toBe(9)
  expect(maximum).toBe(3)
  expect(h.node.mock.calls.every(([req]) => req.requireTor)).toBe(true)
  await expect(pending).resolves.toMatchObject({ data: info })
})

it('keeps a delayed proxy if it answers before the reserve', async () => {
  h.http.mockImplementation(async (url) =>
    url.endsWith('/ping') ? new Promise((resolve) => setTimeout(() => resolve(ok()), 1600)) : ok()
  )
  h.node.mockImplementation((req) => silent(req.signal))
  const pending = read()
  await vi.advanceTimersByTimeAsync(1601)
  expect(h.node).toHaveBeenCalled()
  await expect(pending).resolves.toMatchObject({ data: info })
  expect(connectionState.route).toBe('proxy')
  expect(connectionState.reason).toBeNull()
})

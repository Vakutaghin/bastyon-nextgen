import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createTurnPool, watchNetworkChange } from './turn-pool'

const udp = [1, 2, 3, 4, 5].map((i) => 'turn:u' + i + '.test:3478?transport=udp')
const tcp = [1, 2, 3].map((i) => 'turn:t' + i + '.test:3478?transport=tcp')
const tcp443 = 'turn:t.test:443?transport=tcp'
const tls443 = 'turns:t.test:443?transport=tcp'
const stun = 'stun:s.test:3478'
const all = [{ urls: [...udp, ...tcp, tcp443, tls443, stun], username: 'a', credential: 'new' }]
const urls = (servers: RTCIceServer[]) => servers.flatMap((s) => s.urls)

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('races backups without hiding TCP 443 behind UDP or conflating it with TLS', () => {
  const pool = createTurnPool()
  const first = pool.select(all)
  expect(urls(first)).toEqual([stun, ...udp.slice(0, 2), ...tcp.slice(0, 2), tcp443, tls443])
  const second = pool.select(all, new Set(urls(first)))
  expect(urls(second)).toEqual([stun, ...udp.slice(2, 4), tcp[2], tcp[0], tcp443, tls443])
  expect(urls(all)).toEqual([...udp, ...tcp, tcp443, tls443, stun])
})

it('retains successful addresses, temporarily avoids failures, expires and resets on network change', () => {
  const pool = createTurnPool()
  pool.remember(udp[3]!, true)
  pool.remember(udp[0]!, false)
  expect(urls(pool.select(all))).toContain(udp[3])
  expect(urls(pool.select(all))).not.toContain(udp[0])
  vi.advanceTimersByTime(60001)
  expect(urls(pool.select(all))).toContain(udp[0])
  expect(urls(pool.select(all))).toContain(udp[3])
  vi.advanceTimersByTime(600000)
  expect(urls(pool.select(all))).not.toContain(udp[3])
  pool.remember(udp[3]!, true)
  pool.clear()
  expect(urls(pool.select(all))).not.toContain(udp[3])
})

it('keeps only freshly supplied credentials and URLs and never drops every relay', () => {
  const pool = createTurnPool()
  pool.remember(tcp443, true)
  const next = [
    { urls: udp[0]!, username: 'other', credential: 'fresh' },
    { urls: tls443, credential: 'next' },
  ]
  pool.remember(udp[0]!, false)
  expect(pool.select(next)).toEqual([next[1]])
  pool.remember(tls443, false)
  expect(pool.select(next)).toEqual(next)
  expect(pool.select([])).toEqual([])
})

it('distinguishes network handoffs and reconnects from bandwidth changes and removes listeners', () => {
  const connection = Object.assign(new EventTarget(), { type: 'wifi' })
  vi.stubGlobal('navigator', { connection })
  const changed = vi.fn()
  const stop = watchNetworkChange(changed)
  connection.dispatchEvent(new Event('change'))
  expect(changed).not.toHaveBeenCalled()
  connection.type = 'cellular'
  connection.dispatchEvent(new Event('change'))
  window.dispatchEvent(new Event('online'))
  expect(changed).toHaveBeenCalledTimes(2)
  stop()
  connection.type = 'wifi'
  connection.dispatchEvent(new Event('change'))
  window.dispatchEvent(new Event('online'))
  expect(changed).toHaveBeenCalledTimes(2)
})

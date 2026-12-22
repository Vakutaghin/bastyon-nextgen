import { beforeEach, afterEach, describe, vi, it, expect } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useTorStore } from '@/stores/tor-store'
import { TorNotReadyError } from '@/helpers/tor/tor-gate'
import { resetProxySelection, currentProxy, markProxyAlive } from './node-selector'
import { resetReachabilityForTests, isUnreachable, probeRound } from './reachability'
import { getByPRC, fetchHttp } from './request'
import servers from '@nextgen/pocketnet/servers'

const fetcher = vi.hoisted(() => vi.fn())
vi.mock('./fetch-strategies', () => ({ appFetch: fetcher }))
vi.mock('./request-signing', () => ({ signHttpDataIfNeeded: async (d: object) => d }))
vi.mock('./direct-nodes/connection-route', () => ({
  connectionRoute: async () => 'proxy',
  mayFallBackToDirect: async () => false,
}))

const rpc = { method: 'getnodeinfo', parameters: [] }
const pinned = { host: 'service.test', port: 443 }
const serversList = servers.servers.production.proxy
const selected = serversList[0]!

beforeEach(() => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  const tor = useTorStore()
  tor.available = tor.enabled = true
  tor.status = 'bootstrapping'
  fetcher.mockReset().mockImplementation(async () => Response.json({ data: 'ok' }))
})

afterEach(() => {
  resetProxySelection()
  resetReachabilityForTests()
  vi.useRealTimers()
})

describe('Tor до таймера сервера', () => {
  it.each([30, 90])('адресный HTTP и RPC после %i секунд запуска', async (wait) => {
    const pending = Promise.all([
      getByPRC(rpc, pinned),
      fetchHttp({ path: 'test', data: {}, options: pinned }),
    ])
    await vi.advanceTimersByTimeAsync(wait * 1000)
    expect(fetcher).not.toHaveBeenCalled()
    useTorStore().status = 'ready'
    await vi.advanceTimersByTimeAsync(0)
    await expect(pending).resolves.toEqual([{ data: 'ok' }, 'ok'])
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it.each([false, true])('121 с, смена кандидатов, 241 с, кеш %s', async (warm) => {
    const tor = useTorStore()
    if (warm) markProxyAlive(selected)
    const failed = Promise.allSettled([
      getByPRC(rpc),
      getByPRC({ ...rpc, options: { noFailover: true } }),
      fetchHttp({ path: 'test', data: {} }),
    ])
    const round = probeRound([selected])
    await vi.advanceTimersByTimeAsync(90000)
    tor.attempt++
    tor.status = 'starting'
    await vi.advanceTimersByTimeAsync(31000)
    expect(await failed).toEqual(
      Array(3).fill({ status: 'rejected', reason: expect.objectContaining({ reason: 'timeout' }) })
    )
    await round.any
    expect(round.known(selected)).toBeUndefined()
    expect(round.localError?.()).toBeInstanceOf(TorNotReadyError)
    await vi.advanceTimersByTimeAsync(120000)
    tor.status = 'ready'
    await vi.advanceTimersByTimeAsync(0)
    expect(fetcher).not.toHaveBeenCalled()
    expect(isUnreachable()).toBe(false)
    await Promise.all([getByPRC(rpc), getByPRC(rpc)])
    expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/ping'))).toHaveLength(
      serversList.length
    )
  })

  it('отказ на границе отправки не меняет выбор и не запускает повторы', async () => {
    useTorStore().status = 'ready'
    markProxyAlive(selected)
    fetcher.mockRejectedValue(new TorNotReadyError('failed'))
    for (const noFailover of [true, false]) {
      await expect(getByPRC({ ...rpc, options: { noFailover } })).rejects.toBeInstanceOf(
        TorNotReadyError
      )
      expect(currentProxy()).toEqual(selected)
    }
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(isUnreachable()).toBe(false)
  })

  it('адресный HTTP продолжает отсчет до конца чтения тела', async () => {
    useTorStore().status = 'ready'
    fetcher.mockImplementationOnce(async (_, init) => ({
      ok: true,
      json: () =>
        new Promise((_, reject) =>
          init.signal.addEventListener('abort', () => reject(new Error('aborted')))
        ),
    }))
    const result = expect(fetchHttp({ path: 'x', data: {}, options: pinned })).rejects.toThrow(
      'Request timeout'
    )
    await vi.advanceTimersByTimeAsync(30001)
    await result
  })
})

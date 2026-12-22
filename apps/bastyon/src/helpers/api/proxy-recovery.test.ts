import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import servers from '@nextgen/pocketnet/servers'
import { currentProxy, markProxyAlive, orderedProxies, resetProxySelection } from './node-selector'
import { resetReachabilityForTests } from './reachability'
import { getByPRC } from './request'

const fetchMock = vi.hoisted(() => vi.fn())
vi.mock('./fetch-strategies', () => ({ appFetch: fetchMock }))
vi.mock('./direct-nodes/connection-route', () => ({
  connectionRoute: async () => 'proxy',
  mayFallBackToDirect: async () => false,
}))

const proxies = servers.servers.production.proxy
const first = proxies[0]!
const second = proxies[1]!
const query = { method: 'getnodeinfo', parameters: [] }
const requests: string[] = []
const pings: string[] = []
const available = new Set<string>()

beforeEach(() => {
  available.clear()
  available.add(second.host)
  requests.length = pings.length = 0
  fetchMock.mockImplementation(async (url: string) => {
    const { hostname, pathname } = new URL(url)
    const ping = pathname === '/ping'
    if (ping) pings.push(hostname)
    else requests.push(hostname)
    if (!available.has(hostname))
      throw Object.assign(new Error('TLS name mismatch'), { code: 'ERR_TLS_CERT_ALTNAME_INVALID' })
    return { ok: true, json: async () => ({ data: hostname }) }
  })
})
afterEach(() => {
  resetReachabilityForTests()
  resetProxySelection()
  vi.useRealTimers()
})

describe('повторный выбор прокси', () => {
  it('ошибка транспорта с code переключает RPC, восстановленный сервер участвует в следующем выборе', async () => {
    vi.useFakeTimers()
    markProxyAlive(first)
    expect(await getByPRC(query)).toEqual({ data: second.host })
    expect(requests).toEqual([first.host, second.host])
    expect(currentProxy()?.host).toBe(second.host)
    available.clear()
    available.add(first.host)
    pings.length = 0
    await vi.advanceTimersByTimeAsync(1000)
    expect(await getByPRC(query)).toEqual({ data: first.host })
    expect(pings.sort()).toEqual(proxies.map((p) => p.host).sort())
    expect(currentProxy()?.host).toBe(first.host)
  })

  it('код отказа в ответе RPC не запускает повторный запрос', async () => {
    markProxyAlive(first)
    fetchMock.mockClear()
    const error = { code: -26, message: 'duplicate' }
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ error }) })
    await expect(getByPRC(query)).rejects.toEqual(error)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(currentProxy()?.host).toBe(first.host)
  })

  it('после сбоя noFailover перевыбор происходит только для следующего запроса', async () => {
    markProxyAlive(first)
    await expect(getByPRC({ ...query, options: { noFailover: true } })).rejects.toThrow('TLS')
    expect(requests).toEqual([first.host])
    expect(currentProxy()).toBeNull()
    expect(await getByPRC(query)).toEqual({ data: second.host })
    expect(requests).toEqual([first.host, second.host])
  })

  it('если текущий прокси давно не использовался, повторная проверка видит восстановившийся', async () => {
    vi.useFakeTimers()
    expect((await orderedProxies(proxies))[0]).toEqual(second)
    available.add(first.host)
    expect((await orderedProxies(proxies))[0]).toEqual(second)
    await vi.advanceTimersByTimeAsync(120001)
    expect((await orderedProxies(proxies))[0]).toEqual(first)
  })

  it('не ждет остаток 250 мс, если все прокси выше по списку уже ответили', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation((url: string) => {
      const host = new URL(url).hostname
      if (host === first.host) return new Promise((r) => setTimeout(() => r({ ok: false }), 30))
      if (host === second.host) return Promise.resolve({ ok: true })
      return new Promise(() => {})
    })
    const selected = vi.fn()
    void orderedProxies(proxies).then((list) => selected(list[0]))
    await vi.advanceTimersByTimeAsync(31)
    expect(selected).toHaveBeenCalledWith(second)
  })
})

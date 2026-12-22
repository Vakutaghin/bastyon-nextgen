import config from '@nextgen/pocketnet/servers'
import {
  assertOnline,
  publicRead,
  requestRpc,
  retryWithBackoff,
  rpcData,
} from '@nextgen/pocketnet/network'

export const proxies = config.servers.production.proxy

// No background pings in standalone. Every new read may try the entire list.
export function createGuestRpc(signal?: AbortSignal, initialHost?: string) {
  let preferred = proxies.find((s) => s.host === initialHost) ?? proxies[0]!
  async function rpc<T>(method: string, parameters: unknown[]): Promise<T> {
    const params = publicRead(method, parameters, 'standalone')
    assertOnline(method)
    return retryWithBackoff(
      params,
      {
        signal,
        servers: proxies,
        protocolName: 'RPC',
        isLogicErrorThrowable: true,
        async request(body, host, port, attempt) {
          const raw = await requestRpc(
            fetch,
            body,
            { host, port },
            attempt,
            undefined,
            10_000,
            true
          )
          return rpcData<T>(raw)
        },
      },
      {
        orderedProxies: () => [preferred, ...proxies.filter((server) => server !== preferred)],
        markProxyAlive: (server) => {
          preferred = proxies.find((s) => s.host === server.host)!
        },
      }
    )
  }
  return Object.assign(rpc, { host: () => preferred.host })
}

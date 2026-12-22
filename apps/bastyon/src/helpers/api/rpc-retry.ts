import { isTorNotReadyError } from '@/helpers/tor/tor-gate'
import { orderedProxies, markProxyAlive, markProxyDead } from './node-selector'
import {
  LIVENESS_AFTER_MS,
  SUSPECT_AFTER_MS,
  noteReachable,
  probeRound,
  proxyAnswers,
} from './reachability'
import { retryWithBackoff as retry, type RetryWithBackoffOptions } from '@nextgen/pocketnet/network'
export {
  noProxyAnswered,
  type ServerEndpoint,
  type RetryWithBackoffOptions,
} from '@nextgen/pocketnet/network'

// Only Bastyon has background reachability probes and the network map.
export function retryWithBackoff<P, R>(params: P, opts: RetryWithBackoffOptions<P, R>): Promise<R> {
  return retry(params, opts, {
    isLocalError: isTorNotReadyError,
    orderedProxies,
    markProxyAlive,
    markProxyDead,
    noteReachable,
    health: { LIVENESS_AFTER_MS, SUSPECT_AFTER_MS, proxyAnswers, probeRound },
  })
}

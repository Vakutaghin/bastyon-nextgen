/**
 * RPC + HTTP запросы к Pocketnet прокси-серверам. Тонкая оркестрация:
 * формирование URL/body/error mapping; ретраи и Tor-fetch — в вынесенных модулях.
 *
 * Структура (по аудиту):
 * - `types/request.ts` — все типы (RpcOptions, T_RpcRequestParams, HttpRequestOptions, ...)
 * - `fetch-strategies.ts` — appFetch/matrixFetch/getTauriFetch routing
 * - `request-tor.ts` — Tauri-детект, tor_fetch invoke
 * - `request-signing.ts` — подпись RPC/HTTP параметров через auth-store
 * - `@nextgen/pocketnet/network` — `isLogicError` / `isTimeout500`
 * - `rpc-retry.ts` — `retryWithBackoff` цикл по серверам
 * - `reachability.ts` — сеть есть, а прокси не отвечают: не ждать таймаутов
 */

import servers from '@nextgen/pocketnet/servers'
import {
  PUBLIC_METHODS,
  POST_METHODS,
  requestRpc as sendRpc,
  requestGuard,
  rpcData,
  unwrapRpcArray,
  assertOnline,
  isOfflineNow,
} from '@nextgen/pocketnet/network'
import { torRoute, isTorNotReadyError } from '@/helpers/tor/tor-gate'
import { checkRoute, routeSignal, withRoute } from '@/helpers/tor/route-lifetime'
import { appFetch } from './fetch-strategies'
import { noProxyAnswered, retryWithBackoff, type ServerEndpoint } from './rpc-retry'
import { connectionState } from './direct-nodes/connection-state'
import { anyProxyAlive, markProxyDead, orderedProxies } from './node-selector'
import { noteReachable, noteUnreachable, proxiesReachable, UnreachableError } from './reachability'
import {
  connectionRoute,
  mayFallBackToDirect,
  reportProxiesUnreachable,
  recheck,
} from './direct-nodes/connection-route'
import { bounded, ReadDeadlineError } from './read-budget'
import { directNodes } from './direct-nodes/node-pool'
import { directRpc } from './direct-nodes/direct-rpc'
import { signRpcParamsIfNeeded, signHttpDataIfNeeded } from './request-signing'
import { hasRpcTrafficListeners, reportRpcTraffic, respondingNode } from './rpc-traffic'
import type { T_RpcRequestParams, RpcRequestConfig, HttpRequestParams } from './types/request'

// Re-exports — внешние модули продолжают импортировать всё из @/helpers/api/request.
export type {
  RpcOptions,
  T_RpcRequestParams,
  RpcRequestConfig,
  HttpRequestOptions,
  HttpRequestParams,
  TorFetchRequest,
  TorFetchResponse,
} from './types/request'
export { appFetch, matrixFetch, getTauriFetch } from './fetch-strategies'

/**
 * Выполняет RPC запрос к одному конкретному серверу. Пока открыта схема сети,
 * сообщает ей, какая нода ответила (rpc-traffic).
 */
async function tryRpcRequest(
  params: T_RpcRequestParams,
  host: string,
  port: number,
  signal?: AbortSignal
): Promise<unknown> {
  if (!hasRpcTrafficListeners()) return requestRpc(params, host, port, signal)
  const startedAt = Date.now()
  const report = (ok: boolean, response?: unknown) =>
    reportRpcTraffic({
      proxy: host,
      node: respondingNode(response),
      method: params.method,
      pinned: !!params.options?.node,
      ok,
      ms: Date.now() - startedAt,
    })
  try {
    const response = await requestRpc(params, host, port, signal)
    report(true, response)
    return response
  } catch (error) {
    report(false)
    throw error
  }
}

function requestRpc(params: T_RpcRequestParams, host: string, port: number, signal?: AbortSignal) {
  return sendRpc(
    appFetch,
    params,
    { host, port },
    signal,
    (error) => {
      if (
        !isTorNotReadyError(error) &&
        params.options?.noFailover &&
        !signal?.aborted &&
        !isOfflineNow()
      )
        markProxyDead({ host, port })
    },
    30000,
    PUBLIC_METHODS.has(params.method)
  )
}

/**
 * Выполняет HTTP запрос к одному конкретному серверу.
 * Подписывает data (если требуется) и обрабатывает 401 как auth-ошибку.
 */
async function tryHttpRequest(
  params: HttpRequestParams,
  host: string,
  port: number,
  signal?: AbortSignal
): Promise<unknown> {
  const { path, data, options } = params

  const signedData = await signHttpDataIfNeeded(data, options, path)
  if (signal) checkRoute(signal)

  const url = `https://${host}:${port}/${path}`

  const timeout = options?.timeout || 30000
  const guard = requestGuard(timeout, signal)

  try {
    const response = await appFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json;charset=utf-8',
        Accept: 'application/json',
      },
      body: JSON.stringify(signedData),
      signal: guard.signal,
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      const errorMessage = errorData.error || `HTTP ${response.status}: ${response.statusText}`

      if (response.status === 401) {
        console.warn('[request] Auth failed for', path)
        throw new Error(`Authentication failed: ${errorMessage}`)
      }

      throw new Error(errorMessage)
    }

    const result = await response.json()
    checkRoute(guard.signal)

    // Проверяем наличие ошибки в ответе
    if (result.error) {
      if (result.error === 'Unauthorized' || result.error.includes('401')) {
        console.error('Authentication error in response', { path, error: result.error })
        throw new Error(`Authentication failed: ${result.error}`)
      }
      throw new Error(result.error)
    }

    return result.data || result
  } catch (error) {
    if (guard.aborted()) {
      const why = guard.silenced() ? 'HTTP proxy did not answer a ping' : 'Request timeout'
      throw new Error(why, { cause: error })
    }

    throw error
  } finally {
    guard.stop()
  }
}

/**
 * Выполняет HTTP запрос к Pocketnet серверу с автоматическим переключением между серверами.
 * Использует механизм backoff для оптимизации запросов.
 */
export async function fetchHttp(params: HttpRequestParams): Promise<unknown> {
  // Без сети — сразу ошибка, без перебора прокси (helpers/api/offline).
  const signal = routeSignal()
  assertOnline(params.path, params.options?.host)
  await torRoute('HTTP', signal)
  checkRoute(signal)
  // Если указан конкретный host:port — обращаемся только к нему (для прокси с кошельком и т. п.)
  if (params.options?.host && params.options?.port) {
    return tryHttpRequest(params, params.options.host, params.options.port, signal)
  }

  const proxies = servers.servers.production.proxy as ServerEndpoint[]
  // Это умеет только прокси. Когда идём к нодам напрямую, до прокси обычно не
  // достучаться — не ждём таймаута каждого, а сразу говорим, что недоступен.
  if ((await connectionRoute()) === 'direct' && !(await anyProxyAlive(proxies))) {
    throw new Error(`Proxy servers are unreachable: ${params.path}`)
  }
  // Связи нет, и свежий пинг никого не нашёл — сразу (reachability).
  if (!(await proxiesReachable(proxies))) throw new UnreachableError(params.path)

  try {
    return await retryWithBackoff(params, {
      servers: proxies,
      request: tryHttpRequest,
      signal,
      protocolName: 'HTTP',
    })
  } catch (error) {
    if (noProxyAnswered(error)) {
      noteUnreachable()
      throw new UnreachableError(params.path, error)
    }
    throw error
  }
}

/**
 * Начать поиск живой ноды при запуске, не дожидаясь первого запроса: он уходит
 * только после первой отрисовки, и лента ждала ещё и пинга. Режим Tor стор
 * знает из настроек сразу — мимо Tor пинг не пойдёт.
 */
export function warmUpProxies(): void {
  // Без сети пинговать некого: первый запрос после её возврата найдёт ноду сам.
  if (isOfflineNow()) return
  void connectionRoute()
    .then((route) => {
      if (route === 'proxy')
        return orderedProxies(servers.servers.production.proxy as ServerEndpoint[])
    })
    .catch(() => {})
}

/** Все прокси упали по сети (а не ответили ошибкой ноды). */
function proxiesUnreachable(error: unknown): boolean {
  const all = (error as { allErrors?: unknown } | null)?.allErrors
  return (
    Array.isArray(all) &&
    all.length > 0 &&
    all.every((e) => {
      const code = (e as { httpStatus?: number } | null)?.httpStatus
      return !code || [502, 503, 504].includes(code)
    })
  )
}

/**
 * Выполняет RPC запрос к Pocketnet серверу с автоматическим переключением между серверами при ошибках.
 *
 * Логика работы:
 * 1. Если указан config.host/port — использует только указанный сервер (для обратной совместимости).
 * 2. Иначе порядок серверов даёт node-selector: живая нода (health-пинг /ping на
 *    холодном старте, далее стикинесс) первой, мёртвые в хвосте.
 * 3. При «логической» ошибке (структурированной от ноды) — не пробует другие серверы,
 *    кроме случая HTTP-500 с timeout в теле — тогда пробует следующий.
 */
export async function getByPRC(
  params: T_RpcRequestParams,
  config?: RpcRequestConfig
): Promise<unknown> {
  // Без сети — сразу ошибка, без перебора прокси и нод (helpers/api/offline).
  return withRoute(config?.signal, (signal) => routedRpc(params, config, signal))
}

async function routedRpc(
  params: T_RpcRequestParams,
  config: RpcRequestConfig | undefined,
  signal: AbortSignal
) {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
  assertOnline(params.method, config?.host)
  // Wait once, before proxy selection, liveness checks and the wire timer.
  const transport = await torRoute('RPC', signal)
  checkRoute(signal)
  if (config?.host && config?.port) {
    return tryRpcRequest(params, config.host, config.port, signal)
  }

  const single =
    params.options?.noFailover === true ||
    POST_METHODS.has(params.method) ||
    params.method === 'sendcomment' ||
    params.method === 'signrawtransactionwithkey'
  const read = !single && PUBLIC_METHODS.has(params.method)
  const tor = transport === 'tor'
  const run = (s: AbortSignal) => requestOnRoute(params, s, tor, read, single)
  if (!read) return run(signal)
  return bounded(signal, params.options?.timeout ?? (tor ? 45000 : 15000), run)
}

async function requestOnRoute(
  params: T_RpcRequestParams,
  signal: AbortSignal,
  tor: boolean,
  read: boolean,
  single: boolean
) {
  // The Tor node transport is enabled for public reading only. A feed
  // failover must not move a subsequent wallet operation or broadcast.
  const torProxyOnly =
    tor && (!read || params.method === 'txunspent' || params.method === 'getaddressinfo')
  const route = torProxyOnly ? 'proxy' : await connectionRoute()
  checkRoute(signal)
  const proxies = servers.servers.production.proxy as ServerEndpoint[]
  const fallback = read && !torProxyOnly && !params.options?.node && (await mayFallBackToDirect())
  checkRoute(signal)
  const reverse = route === 'direct'
  if (reverse) {
    if (!fallback) return directRpc(params, signal)
    try {
      return await bounded(
        signal,
        tor ? 18000 : 6500,
        (s) => directRpc(params, s),
        () => anyProxyAlive(proxies, true)
      )
    } catch (error) {
      checkRoute(signal)
      const failed = error as { nodesUnavailable?: boolean; name?: string } | null
      if (
        !failed?.nodesUnavailable &&
        failed?.name !== 'NoDirectNodesError' &&
        !(error instanceof ReadDeadlineError)
      )
        throw error
      if (!(await mayFallBackToDirect())) throw error
    }
  }
  if (!reverse && !(await proxiesReachable(proxies))) {
    return viaNodesOrUnreachable(params, fallback, signal)
  }
  if (single) {
    const [server] = await orderedProxies(proxies)
    checkRoute(signal)
    if (!server) throw new Error('No RPC servers available')
    try {
      return await tryRpcRequest(params, server.host, server.port, signal)
    } catch (error) {
      const e = error as { delivery?: string; httpStatus?: number; code?: unknown } | null
      if (
        POST_METHODS.has(params.method) &&
        !e?.delivery &&
        !isTorNotReadyError(error) &&
        ((e?.httpStatus == null && e?.code == null) || [502, 503, 504].includes(e?.httpStatus ?? 0))
      )
        throw Object.assign(
          new Error(error instanceof Error ? error.message : 'Broadcast response lost', {
            cause: error,
          }),
          { delivery: 'unknown' }
        )
      throw error
    }
  }
  const tryProxies = (s: AbortSignal) =>
    retryWithBackoff(params, {
      servers: proxies,
      request: tryRpcRequest,
      signal: s,
      isLogicErrorThrowable: true,
      protocolName: 'RPC',
      maxNodeTimeouts: params.options?.nodeTimeouts,
    })
  try {
    const response =
      fallback && !reverse
        ? await bounded(signal, tor ? 7500 : 2200, tryProxies, async () => {
            if (!(await mayFallBackToDirect())) return false
            checkRoute(signal)
            return (await directNodes(true)).length > 0
          })
        : await tryProxies(signal)
    checkRoute(signal)
    if (!reverse && connectionState.reason === 'unreachable' && connectionState.route === 'proxy')
      connectionState.reason = 'recovered'
    if (reverse) {
      // A successful application read may come from a different chain.
      // Only a valid main-chain probe can change the shared route.
      void recheck()
    }
    return response
  } catch (error) {
    checkRoute(signal)
    if (!reverse && fallback && (error instanceof ReadDeadlineError || proxiesUnreachable(error))) {
      if (await reportProxiesUnreachable(error instanceof ReadDeadlineError)) {
        checkRoute(signal)
        noteReachable()
        return directRpc(params, signal)
      }
    }
    if (noProxyAnswered(error)) {
      noteUnreachable()
      throw new UnreachableError(params.method, error)
    }
    throw error
  }
}

async function viaNodesOrUnreachable(
  params: T_RpcRequestParams,
  fallback: boolean,
  signal: AbortSignal
): Promise<unknown> {
  checkRoute(signal)
  if (fallback && (await reportProxiesUnreachable())) {
    checkRoute(signal)
    noteReachable()
    return directRpc(params, signal)
  }
  throw new UnreachableError(params.method)
}

/**
 * Выполняет RPC запрос с автоматической подписью (если требуется).
 * Использует useAuthStore для получения ключевой пары и адреса.
 *
 * @example
 * // Запрос с авторизацией (по умолчанию auth: true)
 * const result = await getByPRCWithAuth({
 *   method: 'user.get',
 *   parameters: ['address'],
 * })
 *
 * @example
 * // Запрос без авторизации
 * const result = await getByPRCWithAuth({
 *   method: 'content.get',
 *   parameters: ['post', '123'],
 *   options: { auth: false }
 * })
 */
export async function getByPRCWithAuth(
  params: T_RpcRequestParams,
  config?: RpcRequestConfig
): Promise<unknown> {
  const route = routeSignal()
  const signed = await signRpcParamsIfNeeded(params)
  checkRoute(route)
  return getByPRC(signed, config)
}

// ---------------------------------------------------------------------------
// Typed RPC helpers — use these instead of raw getByPRC + unsafe cast
// ---------------------------------------------------------------------------

/**
 * Typed RPC request — returns unwrapped data of type T.
 * Automatically unwraps the standard `{ result, data }` envelope.
 *
 * @throws if the server returns `result === 'error'`
 */
export async function rpcCall<T>(
  params: T_RpcRequestParams,
  config?: RpcRequestConfig
): Promise<T> {
  return rpcData<T>(await getByPRC(params, config))
}

/** Typed RPC request with auth — returns unwrapped data of type T. */
export async function rpcCallWithAuth<T>(
  params: T_RpcRequestParams,
  config?: RpcRequestConfig
): Promise<T> {
  return rpcData<T>(await getByPRCWithAuth(params, config))
}

/** Typed RPC request — returns an array of T (safe: always returns []). */
export async function rpcCallArray<T>(
  params: T_RpcRequestParams,
  config?: RpcRequestConfig
): Promise<T[]> {
  const raw = await getByPRC(params, config)
  return unwrapRpcArray<T>(raw)
}

/** Typed RPC request with auth — returns an array of T. */
export async function rpcCallArrayWithAuth<T>(
  params: T_RpcRequestParams,
  config?: RpcRequestConfig
): Promise<T[]> {
  const raw = await getByPRCWithAuth(params, config)
  return unwrapRpcArray<T>(raw)
}

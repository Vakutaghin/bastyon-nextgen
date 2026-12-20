/**
 * RPC + HTTP запросы к Pocketnet прокси-серверам. Тонкая оркестрация:
 * формирование URL/body/error mapping; ретраи и Tor-fetch — в вынесенных модулях.
 *
 * Структура (по аудиту):
 * - `types/request.ts` — все типы (RpcOptions, T_RpcRequestParams, HttpRequestOptions, ...)
 * - `fetch-strategies.ts` — appFetch/matrixFetch/getTauriFetch routing
 * - `request-tor.ts` — Tauri-детект, tor_fetch invoke
 * - `request-debug.ts` — `window.__torDebug` инфраструктура
 * - `request-signing.ts` — подпись RPC/HTTP параметров через auth-store
 * - `rpc-errors.ts` — `isLogicError` / `isTimeout500`
 * - `rpc-retry.ts` — `retryWithBackoff` цикл по серверам
 * - `reachability.ts` — сеть есть, а прокси не отвечают: не ждать таймаутов
 */

import servers from '@/servers.json'
import { getRpcPath } from './rpc-endpoints'
import { appFetch } from './fetch-strategies'
import { noProxyAnswered, retryWithBackoff, type ServerEndpoint } from './rpc-retry'
import { isLogicError } from './rpc-errors'
import { anyProxyAlive, markProxyDead, orderedProxies } from './node-selector'
import { assertOnline, isOfflineNow } from './offline'
import { noteReachable, noteUnreachable, proxiesReachable, UnreachableError } from './reachability'
import {
  connectionRoute,
  mayFallBackToDirect,
  reportProxiesUnreachable,
} from './direct-nodes/connection-route'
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

/**
 * Свой таймаут запроса и обрыв снаружи (прокси не ответил на пинг, rpc-retry)
 * — один сигнал. `stop` снимает таймер и подписку: тело ответа читается без них.
 */
function requestGuard(timeoutMs: number, outer?: AbortSignal) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onOuter = () => controller.abort()
  outer?.addEventListener('abort', onOuter, { once: true })
  return {
    signal: controller.signal,
    /**
     * Запрос оборван — своим таймером или снаружи. По сигналу, а не по виду
     * ошибки: fetch браузера бросает AbortError, plugin-http Tauri — что-то
     * своё (appFetch это сглаживает, но решает здесь сигнал).
     */
    aborted: () => controller.signal.aborted,
    /** Оборван снаружи: прокси молчит и на пинг. */
    silenced: () => outer?.aborted === true,
    stop() {
      clearTimeout(timer)
      outer?.removeEventListener('abort', onOuter)
    },
  }
}

async function requestRpc(
  params: T_RpcRequestParams,
  host: string,
  port: number,
  signal?: AbortSignal
): Promise<unknown> {
  const useEx = params.options?.ex === true
  const path = getRpcPath(params.method, useEx)
  const url = `https://${host}:${port}${path}`

  // Принудительный таймаут: без него запрос к мёртвой ноде (TCP timeout, не
  // refused) висит до сетевого таймаута ОС (~75с). Живая нода уже отобрана
  // health-пингом (node-selector), поэтому потолок щадящий — это страховка на
  // случай, если нода умерла «на лету».
  const timeout = params.options?.timeout ?? 30000
  const guard = requestGuard(timeout, signal)

  let response: Response
  try {
    response = await appFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json;charset=utf-8',
      },
      body: JSON.stringify(params),
      signal: guard.signal,
    })
  } catch (error) {
    guard.stop()
    // Транзакцию не повторяем. Следующий самостоятельный запрос заново выберет прокси.
    if (params.options?.noFailover && !isOfflineNow()) markProxyDead({ host, port })
    if (guard.aborted()) {
      const why = guard.silenced()
        ? 'RPC proxy did not answer a ping'
        : `RPC request timeout after ${timeout}ms`
      throw new Error(why, { cause: error })
    }
    // До HTTP-ответа code относится к транспорту (например, TLS), а не к RPC.
    // Сохраняем исходную ошибку в cause, чтобы перебор мог продолжиться.
    if (isLogicError(error)) {
      const message = (error as { message?: unknown }).message
      throw new Error(typeof message === 'string' ? message : 'RPC transport error', {
        cause: error,
      })
    }
    throw error
  }
  guard.stop()

  // Для некоторых методов (например, user.get) 500 может означать "не найдено"
  // Пытаемся прочитать тело ответа, даже если статус не OK
  let responseData: unknown
  try {
    responseData = await response.json()
  } catch {
    if (!response.ok) {
      throw new Error(`RPC request failed: ${response.status} ${response.statusText}`)
    }
    throw new Error('RPC request failed: Invalid JSON response')
  }

  // Если статус не OK, проверяем, является ли это ожидаемой ошибкой
  if (!response.ok) {
    // Для user.get 500 может означать "аккаунт не найден" (незарегистрирован)
    // Это нормальная ситуация, не ошибка
    if (params.method === 'user.get' && response.status === 500) {
      return { data: null }
    }

    const errorObj = responseData as { error?: unknown; message?: unknown } | null

    // Определяем, что бросаем. Если ответ содержит JSON с ошибкой — бросаем его.
    let thrown: unknown
    if (responseData && typeof responseData === 'object' && 'error' in responseData) {
      thrown = errorObj?.error || responseData
    } else {
      const errorMessage =
        errorObj?.error ||
        errorObj?.message ||
        `RPC request failed: ${response.status} ${response.statusText}`
      thrown = new Error(String(errorMessage))
    }

    // P2-3: прокидываем httpStatus на объект ошибки — без него isTimeout500
    // никогда не срабатывал, и failover по HTTP-500-timeout был мёртв.
    if (thrown && typeof thrown === 'object') {
      ;(thrown as { httpStatus?: number }).httpStatus = response.status
    }
    throw thrown
  }

  // Если статус OK, но есть error в ответе (нестандартное поведение некоторых методов)
  if (
    responseData &&
    typeof responseData === 'object' &&
    'error' in responseData &&
    (responseData as { error?: unknown }).error
  ) {
    throw (responseData as { error?: unknown }).error
  }

  return responseData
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

    guard.stop()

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
    guard.stop()

    if (guard.aborted()) {
      const why = guard.silenced() ? 'HTTP proxy did not answer a ping' : 'Request timeout'
      throw new Error(why, { cause: error })
    }

    throw error
  }
}

/**
 * Выполняет HTTP запрос к Pocketnet серверу с автоматическим переключением между серверами.
 * Использует механизм backoff для оптимизации запросов.
 */
export async function fetchHttp(params: HttpRequestParams): Promise<unknown> {
  // Без сети — сразу ошибка, без перебора прокси (helpers/api/offline).
  assertOnline(params.path, params.options?.host)
  // Если указан конкретный host:port — обращаемся только к нему (для прокси с кошельком и т. п.)
  if (params.options?.host && params.options?.port) {
    return tryHttpRequest(params, params.options.host, params.options.port)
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
  void orderedProxies(servers.servers.production.proxy as ServerEndpoint[]).catch(() => {})
  void connectionRoute().catch(() => {})
}

/** Все прокси упали по сети (а не ответили ошибкой ноды). */
function proxiesUnreachable(error: unknown): boolean {
  const all = (error as { allErrors?: unknown } | null)?.allErrors
  return (
    Array.isArray(all) &&
    all.length > 0 &&
    all.every((e) => !(e as { httpStatus?: unknown } | null)?.httpStatus)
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
  assertOnline(params.method, config?.host)
  if (config?.host && config?.port) {
    return tryRpcRequest(params, config.host, config.port)
  }

  if ((await connectionRoute()) === 'direct') return directRpc(params)

  const proxies = servers.servers.production.proxy as ServerEndpoint[]
  // «Авто»: прокси перестали отвечать — запрос уходит к нодам, если те отвечают.
  const fallback = await mayFallBackToDirect()

  // Связи нет, и свежий пинг никого не нашёл — не перебираем (reachability).
  if (!(await proxiesReachable(proxies))) return viaNodesOrUnreachable(params, fallback)

  // Неидемпотентные вызовы (бродкаст транзакции, V1): один сервер и никакого
  // перебора — таймаут первой ноды не должен отправлять тот же hex второй.
  if (params.options?.noFailover === true) {
    const [server] = await orderedProxies(proxies)
    if (!server) throw new Error('No RPC servers available')
    return tryRpcRequest(params, server.host, server.port)
  }

  // Перебор сам кончается, когда на пинг не ответил ни один прокси: дальше —
  // к нодам («Авто») или «связи нет», без таймаута каждого прокси.
  try {
    return await retryWithBackoff(params, {
      servers: proxies,
      request: tryRpcRequest,
      isLogicErrorThrowable: true,
      protocolName: 'RPC',
      maxNodeTimeouts: params.options?.nodeTimeouts,
    })
  } catch (error) {
    if (fallback && proxiesUnreachable(error) && (await reportProxiesUnreachable())) {
      noteReachable()
      return directRpc(params)
    }
    if (noProxyAnswered(error)) {
      noteUnreachable()
      throw new UnreachableError(params.method, error)
    }
    throw error
  }
}

/**
 * Прокси молчат: в «Авто» — к нодам, если те отвечают (связь, значит, есть),
 * иначе — «связи нет».
 */
async function viaNodesOrUnreachable(
  params: T_RpcRequestParams,
  fallback: boolean
): Promise<unknown> {
  if (fallback && (await reportProxiesUnreachable())) {
    noteReachable()
    return directRpc(params)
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
  const signed = await signRpcParamsIfNeeded(params)
  return getByPRC(signed, config)
}

// ---------------------------------------------------------------------------
// Typed RPC helpers — use these instead of raw getByPRC + unsafe cast
// ---------------------------------------------------------------------------

import type { BaseRpcResponse } from '@/types/rpc-responses/common'
import { unwrapRpcResponse, unwrapRpcArray } from '@/helpers/common/response-parser'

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
  const raw = (await getByPRC(params, config)) as BaseRpcResponse<T> | T
  if (
    raw &&
    typeof raw === 'object' &&
    'result' in raw &&
    (raw as BaseRpcResponse<T>).result === 'error'
  ) {
    throw new Error((raw as BaseRpcResponse<T>).error ?? 'RPC error')
  }
  const data = unwrapRpcResponse<T>(raw)
  if (data === null) {
    throw new Error('RPC response contained no data')
  }
  return data
}

/** Typed RPC request with auth — returns unwrapped data of type T. */
export async function rpcCallWithAuth<T>(
  params: T_RpcRequestParams,
  config?: RpcRequestConfig
): Promise<T> {
  const raw = (await getByPRCWithAuth(params, config)) as BaseRpcResponse<T> | T
  if (
    raw &&
    typeof raw === 'object' &&
    'result' in raw &&
    (raw as BaseRpcResponse<T>).result === 'error'
  ) {
    throw new Error((raw as BaseRpcResponse<T>).error ?? 'RPC error')
  }
  const data = unwrapRpcResponse<T>(raw)
  if (data === null) {
    throw new Error('RPC response contained no data')
  }
  return data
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

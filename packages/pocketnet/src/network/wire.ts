import { isCatalogMethod } from './rpc-spec'
import { getRpcPath } from './rpc-endpoints'
import { isLogicError } from './rpc-errors'
import type { T_RpcRequestParams } from './types'
import type { ServerEndpoint } from './rpc-retry'

export function requestGuard(timeoutMs: number, outer?: AbortSignal) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onOuter = () => controller.abort()
  if (outer?.aborted) onOuter()
  else outer?.addEventListener('abort', onOuter, { once: true })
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

// Keep cancellation active through body consumption. A server can stall after headers.
export async function proxyPost<T>(
  fetcher: typeof fetch,
  server: ServerEndpoint,
  path: string,
  body: object,
  timeout: number,
  signal: AbortSignal | undefined,
  read: (response: Response) => Promise<T>,
  onTransportFailure?: (error: unknown) => void
): Promise<T> {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
  const guard = requestGuard(timeout, signal)
  let received = false
  try {
    const init: RequestInit & { maxRedirections: number } = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json;charset=utf-8' },
      body: JSON.stringify(body),
      credentials: 'omit',
      redirect: 'manual',
      maxRedirections: 0,
      signal: guard.signal,
    }
    const response = await fetcher(`https://${server.host}:${server.port}/${path}`, init)
    if (
      response.redirected ||
      response.type === 'opaqueredirect' ||
      (response.status >= 300 && response.status < 400)
    )
      throw new Error('RPC redirect blocked')
    received = true
    const value = await read(response)
    if (guard.aborted()) throw new DOMException('Cancelled', 'AbortError')
    return value
  } catch (error) {
    if (!received || guard.aborted()) onTransportFailure?.(error)
    if (guard.aborted()) {
      const why = guard.silenced()
        ? 'RPC proxy did not answer a ping'
        : `RPC request timeout after ${timeout}ms`
      throw Object.assign(new Error(why), { cause: error })
    }
    // Codes raised before the HTTP response describe transport, not node errors.
    if (!received && isLogicError(error)) {
      const message = (error as { message?: unknown }).message
      throw Object.assign(
        new Error(typeof message === 'string' ? message : 'RPC transport error'),
        { cause: error }
      )
    }
    throw error
  } finally {
    guard.stop()
  }
}

export function requestRpc(
  fetcher: typeof fetch,
  params: T_RpcRequestParams,
  server: ServerEndpoint,
  signal?: AbortSignal,
  onTransportFailure?: (error: unknown) => void,
  timeout = 30000,
  requireEnvelope = isCatalogMethod(params.method)
) {
  const path = getRpcPath(params.method, params.options?.ex === true)
  return proxyPost(
    fetcher,
    server,
    path.slice(1),
    params,
    params.options?.timeout ?? timeout,
    signal,
    (response) => decodeRpc(response, params.method, requireEnvelope),
    onTransportFailure
  )
}

async function decodeRpc(
  response: Response,
  method: string,
  requireEnvelope: boolean
): Promise<unknown> {
  // Для некоторых методов (например, user.get) 500 может означать "не найдено"
  // Пытаемся прочитать тело ответа, даже если статус не OK
  const retryAfter = response.status === 429 ? response.headers?.get?.('retry-after') : null
  let responseData: unknown
  try {
    responseData = await response.json()
  } catch {
    if (!response.ok) {
      throw Object.assign(
        new Error(`RPC request failed: ${response.status} ${response.statusText}`),
        { httpStatus: response.status, ...(retryAfter ? { retryAfter } : {}) }
      )
    }
    throw new Error('RPC request failed: Invalid JSON response')
  }

  // Если статус не OK, проверяем, является ли это ожидаемой ошибкой
  if (!response.ok) {
    // Для user.get 500 может означать "аккаунт не найден" (незарегистрирован)
    // Это нормальная ситуация, не ошибка
    if (method === 'user.get' && response.status === 500) {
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
    if ([401, 403, 429].includes(response.status) && (!thrown || typeof thrown !== 'object')) {
      thrown = new Error(String(thrown))
    }
    if (thrown && typeof thrown === 'object') {
      Object.assign(thrown, { httpStatus: response.status, ...(retryAfter ? { retryAfter } : {}) })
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

  if (
    requireEnvelope &&
    (!responseData ||
      typeof responseData !== 'object' ||
      !('data' in responseData) ||
      ('result' in responseData && responseData.result !== 'success'))
  )
    throw new Error('Invalid RPC response')
  return responseData
}

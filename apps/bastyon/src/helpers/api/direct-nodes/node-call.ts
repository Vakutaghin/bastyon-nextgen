/**
 * Один вызов метода у одной ноды напрямую: параметры приводятся к типам, как
 * у прокси, сертификат сверяется с запомненным, ответ ноды
 * (`{result, error, id}`) разбирается в результат или ошибку.
 */

import { torRoutingMode } from '@/helpers/tor/tor-gate'
import { routeSignal, checkRoute } from '@/helpers/tor/route-lifetime'
import servers from '@nextgen/pocketnet/servers'
import { NodePinMismatchError, nodeLinkRequest } from './native-link'
import { pinOf, rememberPin } from './node-pins'
import { coerceParams, nodePath } from '@nextgen/pocketnet/network'

export const NODE_PORT = servers.servers.production.nodes.port
export const NODE_WSS_PORT = servers.servers.production.nodes.wss

/**
 * Нода недоступна или не смогла ответить — стоит спросить другую. `busy` —
 * нода жива, но её очередь переполнена: из рабочих её не убираем.
 */
export class NodeTransportError extends Error {
  override readonly name = 'NodeTransportError'
  constructor(
    readonly host: string,
    message: string,
    options?: { cause?: unknown; busy?: boolean }
  ) {
    super(`node ${host}: ${message}`, options)
    this.busy = options?.busy === true
  }
  readonly busy: boolean
}

/** Ошибка, после которой стоит спросить другую ноду. */
export function isNodeTransportError(error: unknown): boolean {
  return error instanceof NodeTransportError || error instanceof NodePinMismatchError
}

interface NodeReply {
  result?: unknown
  error?: { code?: unknown; message?: unknown } | null
}

export interface NodeCallOptions {
  timeoutMs?: number
  signal?: AbortSignal
}

const DEFAULT_TIMEOUT_MS = 30_000

/**
 * Результат метода (`result` ответа ноды). Ошибка ноды бросается её объектом
 * `{code, message}` с `httpStatus` — так же, как её пересылает прокси, и
 * дальше её разбирают те же функции (rpc-errors, node-reject).
 */
export async function nodeCall(
  host: string,
  method: string,
  params: unknown,
  options: NodeCallOptions = {}
): Promise<unknown> {
  if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const route = routeSignal()
  const mode = await torRoutingMode()
  checkRoute(route)
  if (mode !== 'direct' && mode !== 'tor') throw new DOMException('Route unavailable', 'AbortError')
  if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const endpoint = `${host}:${NODE_PORT}`
  // Вне try: ошибка здесь — наша, а не ноды, и в сбой связи её не превращаем.
  const body = JSON.stringify({ method, params: coerceParams(method, params) })
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onAbort = () => controller.abort()
  options.signal?.addEventListener('abort', onAbort, { once: true })

  let reply: { status: number; body: string; fingerprint: string }
  try {
    reply = await nodeLinkRequest({
      host,
      requireTor: mode === 'tor',
      port: NODE_PORT,
      path: nodePath(method),
      body,
      pin: pinOf(endpoint),
      timeoutMs,
      signal: controller.signal,
    })
  } catch (error) {
    if (error instanceof NodePinMismatchError) throw error
    if (options.signal?.aborted) throw error
    const message = controller.signal.aborted ? `timeout after ${timeoutMs}ms` : String(error)
    throw new NodeTransportError(host, message, { cause: error })
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
  }

  checkRoute(route)
  if (options.signal?.aborted) throw new DOMException('Cancelled', 'AbortError')

  if ([401, 403, 429].includes(reply.status)) {
    throw Object.assign(new Error('Node request denied'), { httpStatus: reply.status })
  }
  let parsed: NodeReply
  try {
    parsed = JSON.parse(reply.body) as NodeReply
  } catch {
    throw new NodeTransportError(host, `HTTP ${reply.status}: not JSON`)
  }
  const error = parsed?.error
  if (error && typeof error === 'object') {
    // Очередь ноды переполнена — ответит другая.
    if (String(error.message ?? '').includes('Work queue depth exceeded')) {
      throw new NodeTransportError(host, 'busy', { busy: true })
    }
    throw Object.assign({ ...error }, { httpStatus: reply.status })
  }
  if (reply.status >= 400) {
    // Очередь переполнена — прокси получал это так же, строкой с кодом 500.
    const busy = String(parsed?.error ?? '').includes('Work queue depth exceeded')
    throw new NodeTransportError(host, `HTTP ${reply.status}`, { busy })
  }
  if (
    reply.status < 200 ||
    reply.status >= 300 ||
    !parsed ||
    typeof parsed !== 'object' ||
    !('result' in parsed) ||
    parsed.error != null
  ) {
    throw new NodeTransportError(host, 'invalid RPC response')
  }
  if (method === 'getnodeinfo') {
    const info = parsed.result as {
      chain?: unknown
      lastblock?: { height?: unknown; hash?: unknown }
    }
    if (
      info?.chain !== 'main' ||
      !Number.isSafeInteger(info?.lastblock?.height) ||
      typeof info?.lastblock?.hash !== 'string' ||
      !info.lastblock.hash
    ) {
      throw new NodeTransportError(host, 'invalid chain')
    }
  }
  const pinned = pinOf(endpoint)
  if (pinned && pinned !== reply.fingerprint.toLowerCase()) throw new NodePinMismatchError(host)
  rememberPin(endpoint, reply.fingerprint)
  return parsed.result
}

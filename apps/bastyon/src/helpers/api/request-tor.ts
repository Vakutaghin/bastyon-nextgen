/**
 * Tor-туннель через команду `tor_fetch` (Tauri на компьютере, плагин Tor на
 * Android — `tor-bridge`). Энкодит request как base64, передаёт в Rust,
 * декодирует ответ обратно в `Response`.
 *
 * Все вспомогательные helpers для конвертации body/headers сюда же —
 * они нигде больше не используются и тесно связаны с `tor_fetch` контрактом.
 */

import type { TorFetchRequest, TorFetchResponse } from './types/request'
import { recordTorRequest } from './request-debug'
import { TorNotReadyError } from '@/helpers/tor/tor-gate'
import { torInvoke } from '@/helpers/tor/tor-bridge'

import { routeSignal } from '@/helpers/tor/route-lifetime'
import { generateOperationId } from '@/helpers/tor/tor-operation'
import { isTauriEnv } from '@/helpers/tor/tor-platform'
export { isTauriEnv }

/** In Tauri production, browser fetch hits CORS (e.g. Authorization not allowed). Plugin-http bypasses CORS. */
export async function getTauriFetch(): Promise<typeof globalThis.fetch | undefined> {
  const isTauri = isTauriEnv() || import.meta.env?.VITE_TAURI === 'true'
  if (!isTauri) return undefined
  try {
    const { fetch: tauriFetch } = await import('@tauri-apps/plugin-http')
    return tauriFetch as typeof globalThis.fetch
  } catch {
    return undefined
  }
}

function resolveUrl(url: string): URL {
  return new URL(url, typeof document === 'undefined' ? undefined : document.baseURI)
}

export function isSameOriginUrl(url: string): boolean {
  if (typeof window === 'undefined') return false
  try {
    const target = resolveUrl(url)
    const origin = new URL(window.location.href)
    if (origin.origin === 'null') {
      return target.protocol === origin.protocol && target.host === origin.host
    }
    return target.origin === origin.origin
  } catch {
    return false
  }
}

/** Префикс ошибки Rust-команд при незапущенном Tor (`tor::TOR_NOT_READY`). */
const TOR_NOT_READY_PREFIX = 'tor_not_ready'

export function raceWithAbort<T>(
  p: Promise<T>,
  signal: AbortSignal | null | undefined
): Promise<T> {
  if (!signal) return p
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'))
    if (signal.aborted) {
      onAbort()
      p.catch(() => {})
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
    p.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
}

/** Что fetch-init не выражает. */
export interface TorFetchOptions {
  /** Свой предел на весь запрос вместо 120 с клиента Rust — для больших загрузок. */
  timeoutMs?: number
}

// --- body/header conversion helpers (torFetch и nativeFetch) ----------------

export function inputToUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.toString()
  return input.url
}

export function headersToRecord(
  input: RequestInfo | URL,
  init?: RequestInit
): Record<string, string> {
  const out: Record<string, string> = {}
  const collect = (h: HeadersInit) => {
    if (h instanceof Headers) {
      h.forEach((v, k) => {
        out[k] = v
      })
    } else if (Array.isArray(h)) {
      for (const [k, v] of h) out[k] = v
    } else {
      Object.assign(out, h)
    }
  }
  if (input instanceof Request && input.headers) collect(input.headers)
  if (init?.headers) collect(init.headers)
  return out
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk) as unknown as number[])
  }
  return btoa(bin)
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
// Должен совпадать с transport.rs. В JSON идет максимум 256 КиБ base64.
const CHUNK = 192 * 1024
const MAX_UPLOAD = 512 * 1024 * 1024
type Chunk = Pick<TorFetchResponse, 'body_b64' | 'more'>

class Transfer {
  readonly id = generateOperationId()
  readonly controller = new AbortController()
  readonly signal = this.controller.signal
  private readonly route = routeSignal()
  private prepared = false
  sent = false

  constructor(private caller?: AbortSignal | null) {
    if (caller?.aborted) this.abort()
    else {
      caller?.addEventListener('abort', this.abort, { once: true })
      this.route.addEventListener('abort', this.abort, { once: true })
    }
  }

  private abort = () => this.controller.abort()

  check() {
    if (this.signal.aborted) throw this.error()
  }

  error() {
    return Object.assign(new DOMException('Aborted', 'AbortError'), {
      delivery: this.sent ? 'unknown' : 'not-sent',
    })
  }

  async prepare() {
    this.check()
    if (this.prepared) return
    const pending = torInvoke('tor_prepare', { id: this.id }, this.signal)
    try {
      await raceWithAbort(pending, this.signal)
      this.prepared = true
    } catch (error) {
      if (this.signal.aborted) void pending.then(() => this.cancel()).catch(() => {})
      throw error
    }
    this.check()
  }

  cancel() {
    void torInvoke('tor_cancel', { id: this.id }).catch(() => {})
  }

  finish(cancel = false) {
    this.caller?.removeEventListener('abort', this.abort)
    this.route.removeEventListener('abort', this.abort)
    if (cancel && this.prepared) this.cancel()
    this.prepared = false
  }
}

async function prepareBody(req: Request, body: BodyInit | null | undefined, job: Transfer) {
  if (body instanceof Blob) {
    if (body.size > MAX_UPLOAD) throw new RangeError('tor_body_too_large')
    if (body.size <= CHUNK) {
      const bytes = await raceWithAbort(body.arrayBuffer(), job.signal)
      job.check()
      return bytesToBase64(new Uint8Array(bytes))
    }
  }
  if (!req.body) return undefined
  const reader = req.body.getReader()
  let first: Uint8Array | undefined
  let total = 0
  try {
    for (;;) {
      const { value, done } = await raceWithAbort(reader.read(), job.signal)
      job.check()
      if (done) return total <= CHUNK ? bytesToBase64(first ?? new Uint8Array()) : undefined
      total += value.length
      if (total > MAX_UPLOAD) throw new RangeError('tor_body_too_large')
      if (total <= CHUNK) {
        if (!first) first = value
        else {
          const merged = new Uint8Array(total)
          merged.set(first)
          merged.set(value, first.length)
          first = merged
        }
        continue
      }
      await job.prepare()
      for (const bytes of first ? [first, value] : [value]) {
        for (let i = 0; i < bytes.length; i += CHUNK) {
          job.check()
          const data = bytesToBase64(bytes.subarray(i, i + CHUNK))
          await raceWithAbort(
            torInvoke('tor_write_chunk', { id: job.id, data }, job.signal),
            job.signal
          )
        }
      }
      first = undefined
    }
  } catch (e) {
    void reader.cancel().catch(() => {})
    throw e
  } finally {
    reader.releaseLock()
  }
}

function responseStream(bytes: Uint8Array, job: Transfer, finish: (error?: unknown) => void) {
  let ended = false
  let abort: () => void
  // Снять подписки, если потребитель проверил только статус и бросил поток.
  // Пока native читает очередную часть, действует таймаут запроса.
  let idle: ReturnType<typeof setTimeout>
  function end(error?: unknown) {
    if (ended) return
    ended = true
    clearTimeout(idle)
    job.signal.removeEventListener('abort', abort)
    job.finish(error !== undefined)
    finish(error)
  }
  return new ReadableStream<Uint8Array>({
    start(controller) {
      abort = () => {
        const error = job.error()
        controller.error(error)
        end(error)
      }
      job.signal.addEventListener('abort', abort)
      controller.enqueue(bytes)
      idle = setTimeout(abort, 60_000)
    },
    async pull(controller) {
      clearTimeout(idle)
      try {
        const next = await torInvoke<Chunk>('tor_read_chunk', { id: job.id }, job.signal)
        if (ended) return
        if (next.body_b64) controller.enqueue(base64ToBytes(next.body_b64))
        if (!next.more) {
          controller.close()
          end()
        } else idle = setTimeout(abort, 60_000)
      } catch {
        if (ended) return
        const safe = job.signal.aborted ? job.error() : new Error('tor_body_failed')
        controller.error(safe)
        end(safe)
      }
    },
    cancel() {
      end(job.error())
    },
  })
}

function metadata(res: Response, url: string, redirected: boolean): Response {
  return Object.defineProperties(res, {
    url: { value: url },
    redirected: { value: redirected },
    clone: { value: () => metadata(Response.prototype.clone.call(res), url, redirected) },
  })
}

export async function torFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
  opts: TorFetchOptions = {}
): Promise<Response> {
  const caller =
    init?.signal !== undefined ? init.signal : input instanceof Request ? input.signal : undefined
  const job = new Transfer(caller)
  const startedAt = performance.now()
  let url = inputToUrl(input)
  const finish = (error?: unknown) =>
    recordTorRequest(performance.now() - startedAt, error !== undefined)
  try {
    job.check()
    const request = new Request(input instanceof Request ? input : resolveUrl(url).href, init)
    const target = new URL(request.url)
    target.hash = ''
    url = target.href
    const req: TorFetchRequest = {
      id: job.id,
      url,
      method: request.method,
      headers: headersToRecord(request),
      body_b64: await prepareBody(request, init?.body, job),
      no_redirect: request.redirect === 'manual' || request.redirect === 'error',
      timeout_ms: opts.timeoutMs,
    }
    await job.prepare()
    job.check()
    job.sent = true
    const resp = await raceWithAbort(
      torInvoke<TorFetchResponse>('tor_fetch', { req }, job.signal),
      job.signal
    )
    job.check()
    if (!resp.used_tor) throw new TorNotReadyError('off', 'tor_fetch answered without Tor')
    const status = resp.status
    if (
      request.redirect === 'error' &&
      [301, 302, 303, 307, 308].includes(status) &&
      resp.headers.some(([k]) => k.toLowerCase() === 'location')
    )
      throw new TypeError('Redirect blocked')
    const empty = request.method === 'HEAD' || [204, 205, 304].includes(status)
    const streamed = !empty && resp.more
    const bytes = empty ? null : base64ToBytes(resp.body_b64)
    const body = streamed && bytes ? responseStream(bytes, job, finish) : bytes
    const finalUrl = resp.final_url || url
    const response = metadata(
      new Response(body as BodyInit | null, {
        status,
        statusText: resp.status_text,
        headers: resp.headers,
      }),
      finalUrl,
      !req.no_redirect && finalUrl !== url
    )
    if (!streamed) {
      job.finish(!!resp.more)
      finish()
    }
    return response
  } catch (error) {
    job.finish(true)
    const message = error instanceof Error ? error.message : String(error)
    if (job.signal.aborted || message === 'tor_cancelled') throw job.error()
    finish(error)
    if (message === 'tor_timeout' || (error instanceof Error && error.name === 'TimeoutError'))
      throw Object.assign(new DOMException('tor_timeout', 'TimeoutError'), {
        delivery: job.sent ? 'unknown' : 'not-sent',
      })
    if (error instanceof TorNotReadyError) throw new TorNotReadyError(error.reason)
    if (message.startsWith(TOR_NOT_READY_PREFIX) || message === 'tor_route_changed') {
      throw new TorNotReadyError(
        'off',
        message === 'tor_route_changed' ? message : TOR_NOT_READY_PREFIX
      )
    }
    const code = ['tor_body_too_large', 'tor_bad_operation', 'tor_bad_base64'].includes(message)
      ? message
      : 'tor_fetch_failed'
    const failure =
      error instanceof TypeError
        ? new TypeError(code)
        : error instanceof RangeError
          ? new RangeError(code)
          : new Error(code)
    if (job.sent && Object.isExtensible(failure)) Object.assign(failure, { delivery: 'unknown' })
    throw failure
  }
}

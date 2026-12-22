/**
 * Drop-in replacement for the standard WebSocket that pipes the connection
 * through the Rust SOCKS5 tunnel into Tor (Tauri on desktop, the Tor plugin
 * on Android — `tor-bridge`).
 *
 * Behaviour mirrors the WebSocket DOM interface closely enough that libraries
 * (e.g. matrix-js-sdk, simple-ws clients) can use it as a transport.
 *
 * Протокол с Rust (V22): id соединения генерирует JS и подписывается на
 * `tor:ws:<id>:*` ДО `tor_ws_connect`; успешный invoke = OPEN. Раньше Rust
 * эмитил `open` синхронно до возврата id, JS подписывался после — событие
 * терялось, и под Tor сокет никогда не открывался.
 *
 * Notes:
 * - `bufferedAmount` counts bytes pending delivery to the native bridge.
 * - `protocol` and `extensions` are not negotiated through the shim yet
 *   (tor_ws_connect currently ignores Sec-WebSocket-Protocol). If a consumer
 *   requires sub-protocols, extend the Rust side to forward them.
 */

import { generateOperationId } from './tor-operation'
import { routeSignal } from './route-lifetime'
import { torInvoke, torListen } from './tor-bridge'
import { TorNotReadyError, routeUnknownWithoutStore, waitForTorRouting } from './tor-gate'

/** Сколько сокет ждёт готовности Tor до отказа. */
export const TOR_WS_WAIT_TIMEOUT_MS = 60_000
export const TOR_WS_OPEN_TIMEOUT_MS = 40_000

export { generateOperationId as generateWsId } from './tor-operation'

const CONNECTING = 0
const OPEN = 1
const CLOSING = 2
const CLOSED = 3

type BinaryType = 'blob' | 'arraybuffer'

type IncomingMessage = { kind: 'text'; data: string } | { kind: 'binary'; data_b64: string }

export class TorWebSocket extends EventTarget implements WebSocket {
  static readonly CONNECTING = CONNECTING
  static readonly OPEN = OPEN
  static readonly CLOSING = CLOSING
  static readonly CLOSED = CLOSED

  readonly CONNECTING = CONNECTING
  readonly OPEN = OPEN
  readonly CLOSING = CLOSING
  readonly CLOSED = CLOSED

  readonly url: string
  readonly protocol = ''
  readonly extensions = ''

  binaryType: BinaryType = 'blob'

  private _readyState: 0 | 1 | 2 | 3 = CONNECTING
  private _bufferedAmount = 0
  private readonly _id: string = generateOperationId()
  /** Rust держит сокет с момента успешного `tor_ws_connect` до `tor_ws_close`. */
  private _rustOpen = false
  private _closeSent = false
  private _unlisteners: Array<() => void> = []
  private _sending = Promise.resolve()
  private readonly _route = routeSignal()
  private readonly _stop = new AbortController()
  private _timer?: ReturnType<typeof setTimeout>
  private _reserved = false
  private _early: Array<() => void> = []
  private _earlySize = 0
  private _changed = () => this._fail(new Error('tor_route_changed'))

  // on* — аксессоры на прототипе, а не поля экземпляра: обработчик вызывается
  // ровно один раз из _onOpen/_onMessage/…; поле-свойство happy-dom вызывал бы
  // ещё раз сам при dispatchEvent (как IDL-атрибут), браузер — нет.
  private _handlers: {
    open: ((this: WebSocket, ev: Event) => unknown) | null
    message: ((this: WebSocket, ev: MessageEvent) => unknown) | null
    error: ((this: WebSocket, ev: Event) => unknown) | null
    close: ((this: WebSocket, ev: CloseEvent) => unknown) | null
  } = { open: null, message: null, error: null, close: null }

  get onopen(): ((this: WebSocket, ev: Event) => unknown) | null {
    return this._handlers.open
  }
  set onopen(fn: ((this: WebSocket, ev: Event) => unknown) | null) {
    this._handlers.open = fn
  }
  get onmessage(): ((this: WebSocket, ev: MessageEvent) => unknown) | null {
    return this._handlers.message
  }
  set onmessage(fn: ((this: WebSocket, ev: MessageEvent) => unknown) | null) {
    this._handlers.message = fn
  }
  get onerror(): ((this: WebSocket, ev: Event) => unknown) | null {
    return this._handlers.error
  }
  set onerror(fn: ((this: WebSocket, ev: Event) => unknown) | null) {
    this._handlers.error = fn
  }
  get onclose(): ((this: WebSocket, ev: CloseEvent) => unknown) | null {
    return this._handlers.close
  }
  set onclose(fn: ((this: WebSocket, ev: CloseEvent) => unknown) | null) {
    this._handlers.close = fn
  }

  constructor(url: string | URL, _protocols?: string | string[]) {
    super()
    this.url = typeof url === 'string' ? url : url.toString()
    this._route.addEventListener('abort', this._changed, { once: true })
    this._init().catch((err) => this._fail(err))
  }

  get readyState(): number {
    return this._readyState
  }

  get bufferedAmount(): number {
    return this._bufferedAmount
  }

  send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
    if (this._readyState === CONNECTING) {
      throw new DOMException(
        "Failed to execute 'send' on 'WebSocket': Still in CONNECTING state.",
        'InvalidStateError'
      )
    }
    if (this._readyState !== OPEN) return

    const size =
      typeof data === 'string'
        ? new Blob([data]).size
        : data instanceof Blob
          ? data.size
          : data.byteLength
    const copy =
      typeof data === 'string' || data instanceof Blob
        ? data
        : ArrayBuffer.isView(data)
          ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice()
          : new Uint8Array(data).slice()
    this._bufferedAmount += size
    this._sending = this._sending.then(async () => {
      try {
        if (this._stop.signal.aborted) return
        const payload = await this._encodeOutgoing(copy)
        if (!this._stop.signal.aborted)
          await torInvoke('tor_ws_send', { id: this._id, payload }, this._stop.signal)
      } catch (e) {
        if (!this._stop.signal.aborted) this._dispatchError(String(e))
      } finally {
        this._bufferedAmount -= size
      }
    })
  }

  close(code?: number, reason?: string): void {
    if (this._readyState === CLOSING || this._readyState === CLOSED) return
    this._readyState = CLOSING
    if (!this._rustOpen) {
      this._onClose(1006, 'closed before open')
      return
    }
    this._timer = setTimeout(() => this._onClose(1006, 'close timeout'), 5000)
    void this._sending
      .then(() => this._closeRust(code ?? 1000, reason ?? ''))
      .then(() => this._onClose(code ?? 1000, reason ?? ''))
  }

  private async _subscribe<T>(event: string, handle: (p: T) => void, size?: (p: T) => number) {
    const off = await torListen<T>('tor:ws:' + this._id + ':' + event, (payload) => {
      if (this._readyState === CONNECTING) {
        this._earlySize += size?.(payload) ?? 0
        if (this._early.length >= 64 || this._earlySize > 1024 * 1024) {
          this._fail(new Error('tor_ws_overflow'))
          return
        }
        this._early.push(() => handle(payload))
      } else if (this._readyState !== CLOSED) handle(payload)
    })
    if (this._readyState !== CONNECTING) {
      off()
      return false
    }
    this._unlisteners.push(off)
    return true
  }

  private async _init(): Promise<void> {
    const signal = this._stop.signal
    const mode = await waitForTorRouting({ signal, timeoutMs: TOR_WS_WAIT_TIMEOUT_MS })
    if (signal.aborted) return
    if (mode !== 'tor') throw new TorNotReadyError(mode === 'failed' ? 'failed' : 'off')
    this._timer = setTimeout(() => this._fail(new Error('tor_ws_timeout')), TOR_WS_OPEN_TIMEOUT_MS)
    if (
      !(await this._subscribe<IncomingMessage>(
        'message',
        (p) => this._onMessage(p),
        (p) => (p.kind === 'text' ? p.data.length * 2 : p.data_b64.length)
      ))
    )
      return
    if (
      !(await this._subscribe<{ code?: number; reason?: string }>('close', (p) =>
        this._onServerClose(p?.code ?? 1006, p?.reason ?? '')
      ))
    )
      return
    if (
      !(await this._subscribe<{ error: string }>('error', (p) =>
        this._dispatchError(p?.error ?? 'unknown')
      ))
    )
      return
    const id = this._id
    await torInvoke('tor_prepare', { id }, signal)
    if (signal.aborted) {
      void torInvoke('tor_cancel', { id }).catch(() => {})
      return
    }
    this._reserved = true
    await torInvoke('tor_ws_connect', { id, url: this.url }, signal)
    if (signal.aborted) return
    clearTimeout(this._timer)
    this._rustOpen = true
    this._onOpen()
    for (const deliver of this._early.splice(0)) {
      if (this._readyState !== OPEN) break
      deliver()
    }
  }

  private async _closeRust(code: number, reason: string): Promise<void> {
    if (this._closeSent) return
    const id = this._id
    try {
      await torInvoke('tor_ws_send', { id, payload: { kind: 'close', code, reason } })
    } catch {
      /* best-effort */
    }
    if (this._closeSent) return
    this._closeSent = true
    try {
      await torInvoke('tor_ws_close', { id })
    } catch {
      /* best-effort */
    }
  }

  private _onOpen(): void {
    if (this._readyState !== CONNECTING) return
    this._readyState = OPEN
    const ev = new Event('open')
    this.dispatchEvent(ev)
    this.onopen?.call(this as unknown as WebSocket, ev)
  }

  /** Close/ошибка со стороны сервера: Rust уже убрал сокет из карты (S60). */
  private _onServerClose(code: number, reason: string): void {
    this._rustOpen = false
    this._closeSent = true
    this._onClose(code, reason)
  }

  private _onMessage(payload: IncomingMessage): void {
    if (this._readyState !== OPEN) return
    let data: string | ArrayBuffer | Blob
    if (payload.kind === 'text') {
      data = payload.data
    } else {
      const bytes = base64ToBytes(payload.data_b64)
      if (this.binaryType === 'arraybuffer') {
        const ab = new ArrayBuffer(bytes.byteLength)
        new Uint8Array(ab).set(bytes)
        data = ab
      } else {
        data = new Blob([bytes as unknown as BlobPart])
      }
    }
    const ev = new MessageEvent('message', { data })
    this.dispatchEvent(ev)
    this.onmessage?.call(this as unknown as WebSocket, ev)
  }

  private _onClose(code: number, reason: string): void {
    if (this._readyState === CLOSED) return
    this._readyState = CLOSED
    clearTimeout(this._timer)
    this._route.removeEventListener('abort', this._changed)
    this._stop.abort()
    this._early.length = 0
    if (this._reserved && !this._closeSent) {
      this._closeSent = true
      void torInvoke('tor_ws_close', { id: this._id }).catch(() => {})
    }
    this._cleanupListeners()
    const ev = new CloseEvent('close', { code, reason, wasClean: code === 1000 })
    this.dispatchEvent(ev)
    this.onclose?.call(this as unknown as WebSocket, ev)
  }

  private _dispatchError(message: string): void {
    const ev = new Event('error')
    ;(ev as Event & { message: string }).message = message
    this.dispatchEvent(ev)
    this.onerror?.call(this as unknown as WebSocket, ev)
  }

  private _fail(err: unknown): void {
    if (this._readyState === CLOSED) return
    this._dispatchError(err instanceof Error ? err.message : String(err))
    this._onClose(1006, 'connect failed')
  }

  private _cleanupListeners(): void {
    for (const u of this._unlisteners) {
      try {
        u()
      } catch {
        /* best-effort */
      }
    }
    this._unlisteners = []
  }

  private async _encodeOutgoing(data: string | Uint8Array | Blob): Promise<object> {
    if (typeof data === 'string') return { kind: 'text', data }
    const bytes = data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data
    return { kind: 'binary', data_b64: bytesToBase64(bytes) }
  }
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

/**
 * Конструктор для новых соединений: `TorWebSocket`, когда Tor включён
 * (даже если ещё бутстрапится — сокет дождётся готовности), иначе
 * нативный. Раньше при `enabled && !ready` уходил нативный сокет (V20).
 */
export async function pickWebSocketCtor(): Promise<typeof WebSocket> {
  try {
    const { useTorStore } = await import('@/stores/tor-store')
    const store = useTorStore()
    if (store.wantsTor) {
      return TorWebSocket as unknown as typeof WebSocket
    }
  } catch {
    // Стора нет, а Tor включён: сокет дождётся Tor или закроется с ошибкой.
    if (routeUnknownWithoutStore()) return TorWebSocket as unknown as typeof WebSocket
  }
  return WebSocket
}

/**
 * WebSocket-сервис для реального времени.
 *
 * Подключается к прокси-серверу Pocketnet по wss://{host}:{wss},
 * авторизуется (signature + address), получает push-сообщения:
 *   - transaction: новая транзакция (с/на наш адрес)
 *   - registered: подтверждение подписки
 *   - new block: новый блок
 *
 * Аналог self.WSn в оригинальном satolist.js:20464
 */

import servers from '@nextgen/pocketnet/servers'
import type { ApiSignature } from '../types/signatures'
import type { KeyPair } from '../types/keys'
import { pickWebSocketCtor, TorWebSocket } from '@/helpers/tor/tor-websocket'
import { torRoutingMode, waitForTorRouting } from '@/helpers/tor/tor-gate'
import { onTorRouteChange } from '@/helpers/tor/route-lifetime'
import { orderedProxies } from '@/helpers/api/node-selector'
import type { ServerEndpoint } from '@/helpers/api/rpc-retry'
import { debugLog } from '@/helpers/common/debug-log'
import { isMobileAppInBackground, onAppForeground } from '@/helpers/common/app-foreground'
import { connectionRoute, onRouteChange } from '@/helpers/api/direct-nodes/connection-route'
import { NODE_WSS_PORT } from '@/helpers/api/direct-nodes/node-call'
import { directNodes, markNodeDead } from '@/helpers/api/direct-nodes/node-pool'
import { NodeWebSocket } from '@/helpers/api/direct-nodes/node-websocket'
import { isOfflineNow } from '@nextgen/pocketnet/network'
import { onNetworkBack } from '@/helpers/api/reachability'

// --- Types ---

export interface WsMessage {
  msg?: string
  mesType?: string
  txid?: string
  addr?: string
  height?: number
  type?: string
  vin?: unknown
  vout?: unknown
  [key: string]: unknown
}

type WsEventType = 'transaction' | 'registered' | 'block' | 'message' | 'open' | 'close'
type WsHandler = (data: WsMessage) => void

// --- Reconnecting logic ---

const RECONNECT_BASE_DELAY = 2000
const RECONNECT_MAX_DELAY = 30000
const CONNECT_TIMEOUT_MS = 10000
/** Через Tor: SOCKS, цепочка до выхода, TLS и рукопожатие — на meek и Snowflake дольше 10 с. */
const TOR_CONNECT_TIMEOUT_MS = 45_000
/** Столько в фоне — открытому сокету уже не верим: сеть могли отрезать молча. */
const STALE_AFTER_BACKGROUND_MS = 60_000

// --- Service ---

class PocketnetWsService {
  private socket: WebSocket | null = null
  private handlers = new Map<WsEventType, Set<WsHandler>>()
  private connected = new Map<string, boolean>()
  private closing = false
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectAttempt = 0
  /** Сокет упал, пока мобильное приложение свёрнуто: подключимся при возвращении (resume). */
  private reconnectDeferred = false
  private connectTimer: ReturnType<typeof setTimeout> | null = null
  /** Адреса, ожидающие подписки (если WS ещё не открыт) */
  private pendingSubscriptions: string[] = []
  /** Адреса, для которых SUBSCRIBE-сообщение уже в полёте — защита от гонок */
  private subscribingAddresses = new Set<string>()
  /**
   * Подключение в полёте: между проверкой readyState и созданием сокета идут
   * два await (выбор ноды, конструктор под Tor), и параллельные connect()
   * (restoreSession + эксплорер) раньше создавали два сокета (S4).
   */
  private connecting: Promise<void> | null = null
  /** Растёт на каждом close(): подключение, начатое до него, сокет уже не создаёт. */
  private generation = 0
  /**
   * Сокет к ноде напрямую (режим подключения «Ноды»): подписка — адресом без
   * подписи, как её делает прокси (proxy16 node/wss.js), ответ —
   * `{result: 'Registered'}`; дальше нода шлёт то же, что пересылал прокси.
   */
  private directNode: string | null = null
  private directAddress: string | null = null

  // Public state
  isConnected = false

  // --- Event subscription ---

  on(event: WsEventType, handler: WsHandler): () => void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set())
    }
    this.handlers.get(event)!.add(handler)

    return () => {
      this.handlers.get(event)?.delete(handler)
    }
  }

  private emit(event: WsEventType, data: WsMessage) {
    this.handlers.get(event)?.forEach((handler) => {
      try {
        handler(data)
      } catch (e) {
        console.error(`[WS] Error in ${event} handler:`, e)
      }
    })
  }

  // --- Connection ---

  connect(): Promise<void> {
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return Promise.resolve()
    }
    if (this.connecting) return this.connecting

    const attempt = this.openSocket().finally(() => {
      if (this.connecting === attempt) this.connecting = null
    })
    this.connecting = attempt
    return attempt
  }

  private async openSocket(): Promise<void> {
    this.closing = false
    const generation = this.generation
    const superseded = () => this.closing || generation !== this.generation

    const route = await connectionRoute().catch(() => 'proxy' as const)
    if (superseded()) return
    if (route === 'direct') {
      let host: string | undefined
      try {
        host = (await directNodes())[0]
      } catch {
        host = undefined
      }
      if (superseded()) return
      if (!host) {
        this.scheduleReconnect()
        return
      }
      this.directNode = host
      debugLog('[WS] Connecting to node', host)
      this.attach(new NodeWebSocket(host, NODE_WSS_PORT) as unknown as WebSocket)
      return
    }
    this.directNode = null

    const proxyList = servers.servers.production.proxy
    if (!proxyList?.length) {
      console.error('[WS] No proxy servers configured')
      return
    }

    // Та же живая нода, что и у RPC (node-selector), а не жёстко proxy[0]:
    // мёртвый первый прокси раньше означал вечный reconnect (S2). Каждая
    // попытка берёт текущую живую — это и есть failover.
    type WsProxy = (typeof proxyList)[number]
    let first: ServerEndpoint | undefined
    try {
      first = (await orderedProxies(proxyList))[0]
    } catch {
      first = undefined
    }
    // wss-порт берём из конфига по host — node-selector знает только host/port.
    const proxy: WsProxy | undefined =
      (first && proxyList.find((p) => p.host === first!.host)) ?? proxyList[0]
    if (!proxy) return
    if (superseded()) return
    const url = `wss://${proxy.host}:${proxy.wss}`

    debugLog('[WS] Connecting to', url)

    // Tor включён: ждём его готовности до сокета. Таймаут соединения
    // раньше шёл с создания сокета и рвал его, пока Tor подключается.
    try {
      let mode = await torRoutingMode()
      if (mode === 'wait') mode = await waitForTorRouting()
      if (mode === 'failed') throw new Error('Tor failed')
    } catch (e) {
      if (superseded()) return
      debugLog('[WS] Tor is not ready:', e)
      this.scheduleReconnect()
      return
    }
    if (superseded()) return

    try {
      const Ctor = await pickWebSocketCtor()
      // close() во время ожидания конструктора: сокет больше не нужен — иначе
      // он открылся бы после закрытия сервиса и жил бы без хозяина.
      if (superseded()) return
      this.attach(new Ctor(url))
    } catch (e) {
      console.error('[WS] Failed to create WebSocket:', e)
      this.scheduleReconnect()
    }
  }

  /** Обработчики сокета — общие для прокси и ноды. */
  private attach(socket: WebSocket) {
    this.socket = socket
    let opened = false

    // Таймаут на установление соединения: зависший SYN иначе держал бы сокет вечно.
    const timeoutMs = socket instanceof TorWebSocket ? TOR_CONNECT_TIMEOUT_MS : CONNECT_TIMEOUT_MS
    this.clearConnectTimer()
    this.connectTimer = setTimeout(() => {
      this.connectTimer = null
      if (this.socket && this.socket.readyState !== WebSocket.OPEN) {
        console.error('[WS] Connect timeout, forcing reconnect')
        try {
          this.socket.close()
        } catch {
          /* noop */
        }
        if (!this.closing) this.scheduleReconnect()
      }
    }, timeoutMs)

    this.socket.onopen = () => {
      opened = true
      debugLog('[WS] Connected!')
      this.clearConnectTimer()
      this.isConnected = true
      this.reconnectAttempt = 0
      this.reconnectDeferred = false
      this.connected.clear()
      this.emit('open', {})

      // Авторизуемся
      this.authorize()
    }

    this.socket.onmessage = (event) => {
      let data: WsMessage
      try {
        data = JSON.parse(typeof event.data === 'string' ? event.data : '{}')
      } catch {
        return
      }

      debugLog('[WS] Raw message:', JSON.stringify(data).substring(0, 300))
      this.handleMessage(data)
    }

    this.socket.onclose = (event) => {
      debugLog('[WS] Closed, code:', event.code, 'reason:', event.reason)
      // Нода не открыла сокет — следующая попытка возьмёт другую.
      if (!opened && this.directNode && !this.closing) markNodeDead(this.directNode)
      this.clearConnectTimer()
      this.isConnected = false
      this.emit('close', {})

      if (!this.closing) {
        this.scheduleReconnect()
      }
    }

    this.socket.onerror = (event) => {
      console.error('[WS] Error:', event)
      // Без этого сокет остаётся в зомби-состоянии (onclose не всегда срабатывает).
      // Закрываем явно — onclose штатно зашедулит reconnect; scheduleReconnect идемпотентен.
      if (this.socket && this.socket.readyState !== WebSocket.CLOSED) {
        try {
          this.socket.close()
        } catch {
          /* noop */
        }
      }
      if (!this.closing) this.scheduleReconnect()
    }
  }

  private clearConnectTimer() {
    if (this.connectTimer) {
      clearTimeout(this.connectTimer)
      this.connectTimer = null
    }
  }

  /**
   * Авторизуется и подписывается на текущий адрес.
   */
  private async authorize() {
    const generation = this.generation
    try {
      const { useAuthStore } = await import('@/blockchain/store/auth-store')
      if (generation !== this.generation) return
      const authStore = useAuthStore()
      const keyPair = authStore.getKeyPair
      const address = authStore.getUserAddress

      if (!keyPair || !address) {
        debugLog('[WS] No keys yet, will subscribe later')
        return
      }

      await this.subscribeAddress(address, keyPair)

      // Обрабатываем отложенные подписки
      for (const pendingAddr of this.pendingSubscriptions) {
        if (generation !== this.generation) return
        if (pendingAddr !== address) {
          await this.subscribeAddress(pendingAddr, keyPair)
        }
      }
      if (generation === this.generation) this.pendingSubscriptions = []
    } catch (e) {
      console.error('[WS] Auth failed:', e)
    }
  }

  /**
   * Подписывается на транзакции для конкретного адреса.
   */
  async subscribeAddress(address: string, keyPair?: KeyPair | null) {
    if (this.connected.get(address)) {
      debugLog('[WS] Already subscribed to', address)
      return
    }
    // Race-guard: одновременный двойной вызов раньше проходил эту проверку до того,
    // как connected.set отрабатывал по ответу сервера.
    if (this.subscribingAddresses.has(address)) {
      debugLog('[WS] Subscription already in flight for', address)
      return
    }

    const generation = this.generation
    this.subscribingAddresses.add(address)
    try {
      // Если WS ещё не открыт, откладываем подписку
      if (!this.isConnected) {
        if (!this.pendingSubscriptions.includes(address)) {
          this.pendingSubscriptions.push(address)
        }
        debugLog('[WS] WS not connected yet, queued subscription for', address)
        return
      }

      if (this.directNode) {
        this.directAddress = address
        debugLog('[WS] Subscribing to address at node:', address)
        this.send(JSON.stringify({ addr: address, nonce: '0', signature: '0', pubkey: '0' }))
        return
      }

      if (!keyPair) {
        const { useAuthStore } = await import('@/blockchain/store/auth-store')
        const authStore = useAuthStore()
        keyPair = authStore.getKeyPair
      }

      if (!keyPair) {
        debugLog('[WS] No keyPair available for subscription')
        return
      }

      let signature: ApiSignature
      try {
        const { generateApiSignature } = await import('@/blockchain/core/signatures')
        if (generation !== this.generation) return
        signature = generateApiSignature(keyPair, address)
      } catch (e) {
        console.error('[WS] Failed to generate signature:', e)
        return
      }

      const message = {
        signature,
        address,
        block: 0,
      }

      debugLog('[WS] Subscribing to address:', address)
      this.send(JSON.stringify(message))
    } finally {
      if (generation === this.generation) this.subscribingAddresses.delete(address)
    }
  }

  // --- Message handling ---

  private handleMessage(data: WsMessage) {
    // Нода подтверждает подписку по-своему.
    if (this.directNode && data.result === 'Registered' && !data.msg) {
      data.msg = 'registered'
      data.addr = this.directAddress ?? undefined
    }

    // Нормализация (аналог satolist.js:23169-23185)
    if (!data.msg && !data.mesType) {
      if (data.vin && data.vout) {
        data.msg = 'transaction'
      }
    }

    if (data.msg === 'transaction' && data.mesType) {
      data.type = data.mesType
      delete data.mesType
    }

    const msgType = data.mesType || data.msg

    switch (msgType) {
      case 'registered':
        if (data.addr) {
          this.connected.set(data.addr as string, true)
          debugLog('[WS] Subscribed to', data.addr, '✓')
        }
        this.emit('registered', data)
        break

      case 'transaction':
        debugLog('[WS] Transaction event:', data.txid, 'addr:', data.addr)
        this.emit('transaction', data)
        break

      case 'new block':
        this.emit('block', data)
        break

      default:
        this.emit('message', data)
        break
    }
  }

  // --- Send ---

  private send(data: string) {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(data)
    } else {
      console.warn('[WS] Cannot send — socket not open, readyState:', this.socket?.readyState)
    }
  }

  // --- Reconnect ---

  private scheduleReconnect() {
    if (this.closing) return
    // Без сети не стучимся: вернётся — подключимся по событию «online» (ниже).
    if (isOfflineNow()) return
    // Idempotent: onerror + onclose из-за одной аварии иначе зашедулили бы два reconnect-а подряд.
    if (this.reconnectTimer) return
    // Свёрнутое мобильное приложение не стучится каждые полминуты (система
    // часто режет ему сеть, а звук держит его в фоне часами): подключимся,
    // когда вернутся.
    if (isMobileAppInBackground()) {
      this.reconnectDeferred = true
      return
    }

    this.reconnectAttempt++
    const delay = Math.min(
      RECONNECT_BASE_DELAY * Math.pow(1.5, this.reconnectAttempt - 1),
      RECONNECT_MAX_DELAY
    )

    debugLog('[WS] Reconnecting in', delay, 'ms (attempt', this.reconnectAttempt, ')')

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      void this.connect()
    }, delay)
  }

  // --- Lifecycle ---

  reconnect() {
    this.close() // сбрасывает reconnectAttempt
    this.closing = false
    void this.connect()
  }

  /**
   * Вернулись в приложение. Пауза перед повтором могла дорасти до 30 с —
   * подключаемся сразу. После долгого фона и открытый сокет мог умереть
   * молча (система отрезала сеть, onclose не пришёл) — открываем новый.
   */
  resume(awayMs: number) {
    if (!this.active || this.closing) return
    if (this.reconnectTimer || this.reconnectDeferred || awayMs >= STALE_AFTER_BACKGROUND_MS) {
      this.reconnect()
    }
  }

  /**
   * Смена аккаунта (X9/S2): подписка живёт только в `onopen`, поэтому новому
   * адресу нужен новый сокет — иначе push'и приходили бы по адресу A.
   * Без адреса — просто закрываем.
   */
  switchAccount(address: string | null) {
    if (!address) {
      this.close()
      return
    }
    this.reconnect()
  }

  close() {
    this.closing = true
    this.generation++
    this.connecting = null
    // Сбрасываем backoff: следующий цикл connect() начнётся с чистого счётчика,
    // а не залипнет на RECONNECT_MAX_DELAY от прошлой неудачной серии.
    this.reconnectAttempt = 0
    this.reconnectDeferred = false

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.clearConnectTimer()
    this.subscribingAddresses.clear()
    // Отложенные подписки прежней сессии не должны уйти в следующий сокет (S2).
    this.pendingSubscriptions = []

    if (this.socket) {
      // onopen тоже: поздний open на брошенном сокете иначе запускал authorize()
      // с подписью в уже закрытое соединение (S3).
      this.socket.onopen = null
      this.socket.onclose = null
      this.socket.onerror = null
      this.socket.onmessage = null
      this.socket.close()
      this.socket = null
    }

    this.isConnected = false
    this.connected.clear()
    this.directAddress = null
  }

  /** Сокет открыт или открывается. */
  get active(): boolean {
    return this.socket !== null || this.connecting !== null
  }

  destroy() {
    this.close()
    this.handlers.clear()
  }
}

/** Singleton */
export const wsService = new PocketnetWsService()

// Запросы пошли другим путём (прокси ↔ ноды напрямую) — уведомления тоже.
onRouteChange(() => {
  if (wsService.active) wsService.reconnect()
})

onAppForeground((awayMs) => wsService.resume(awayMs))

// Сеть вернулась (или прокси снова отвечают): пауза перед повтором могла
// дорасти до 30 с — подключаемся сразу, как после возврата в приложение.
// Сокет мог умереть молча — новый.
if (typeof window !== 'undefined') {
  onNetworkBack(() => wsService.resume(Number.POSITIVE_INFINITY))
}

// Tor включили на ходу: открытый сокет с подпиской адреса шёл мимо Tor.
onTorRouteChange(() => {
  if (wsService.active) wsService.reconnect()
})

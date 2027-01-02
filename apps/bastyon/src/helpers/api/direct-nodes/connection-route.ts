/**
 * Чем идут запросы к блокчейну: через прокси или напрямую к нодам.
 *
 * Настройка «Подключение к сети»:
 * - «Прокси» — как всегда;
 * - «Ноды напрямую» — только ноды (кроме того, что умеет один прокси:
 *   регистрация, переводы, превью ссылок — это по-прежнему через него);
 * - «Авто» (по умолчанию) — прокси, а если ни один не ответил при запуске
 *   или все перестали отвечать по ходу, а ноды отвечают — ноды. Пока идём
 *   напрямую, прокси перепроверяются раз в минуту, при смене сети и при
 *   возврате в приложение; ответил — возвращаемся на него.
 *
 * Ноды — запасной путь: через прокси быстрее (у него кэш и много нод за
 * спиной). Поэтому сбой не в счёт, когда приложение свёрнуто или только что
 * вернулось (система могла отрезать ему сеть, телефон её ещё поднимает), и
 * когда молчат и ноды — значит, сети нет вовсе.
 *
 * С Tor запасной путь к нодам доступен в Авто только через Tor. В браузере прямого подключения
 * нет вовсе — только в приложениях.
 */

import servers from '@nextgen/pocketnet/servers'
import { onTorRouteChange } from '@/helpers/tor/route-lifetime'
import { torRoutingMode } from '@/helpers/tor/tor-gate'
import {
  isAppInBackground,
  isMobileAppInBackground,
  msSinceForeground,
  onAppForeground,
} from '@/helpers/common/app-foreground'
import { anyProxyAlive } from '../node-selector'
import { isOfflineNow } from '@nextgen/pocketnet/network'
import type { ServerEndpoint } from '../rpc-retry'
import {
  invalidateReads,
  connectionState,
  type ConnectionMode,
  type ConnectionRoute,
} from './connection-state'
import { isNodeLinkAvailable } from './native-link'
import { directNodes } from './node-pool'

export type { ConnectionMode, ConnectionRoute } from './connection-state'

const MODE_KEY = 'bastyon_connection_mode'
const RECHECK_MS = 60_000
/** После возврата из фона сбои ещё не в счёт: сеть поднимается. */
const WAKE_GRACE_MS = 15_000
const PROXIES = servers.servers.production.proxy as ServerEndpoint[]

function readMode(): ConnectionMode {
  try {
    const value = globalThis.localStorage?.getItem(MODE_KEY)
    return value === 'proxy' || value === 'direct' ? value : 'auto'
  } catch {
    return 'auto'
  }
}

connectionState.mode = readMode()

/** Решение «Авто»; null — ещё не принималось. */
let autoRoute: ConnectionRoute | null = null
let deciding: Promise<ConnectionRoute> | null = null
let recheckTimer: ReturnType<typeof setInterval> | null = null
let rechecking = false
let epoch = 0
const listeners = new Set<(route: ConnectionRoute) => void>()

/** Подписка на смену маршрута (сокет уведомлений переподключается). */
export function onRouteChange(listener: (route: ConnectionRoute) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function setRoute(route: ConnectionRoute): ConnectionRoute {
  const previous = connectionState.route
  connectionState.route = route
  if (previous !== null && previous !== route) {
    for (const listener of listeners) {
      try {
        listener(route)
      } catch {
        // подписчик не должен ломать выбор
      }
    }
  }
  return route
}

/** Есть ли прямое подключение в этом окружении (приложение, а не браузер). */
export function directAvailable(): boolean {
  return isNodeLinkAvailable()
}

export async function connectionRoute(): Promise<ConnectionRoute> {
  if (!isNodeLinkAvailable()) return setRoute('proxy')
  const version = epoch
  const transport = await torRoutingMode()
  if (version !== epoch) throw new DOMException('Route changed', 'AbortError')
  if (transport !== 'direct' && (transport !== 'tor' || connectionState.mode !== 'auto'))
    return setRoute('proxy')
  const mode = connectionState.mode
  if (mode !== 'auto') return setRoute(mode)
  if (autoRoute) return setRoute(autoRoute)
  if (!deciding) {
    const request = decide(epoch, transport === 'tor').finally(() => {
      if (deciding === request) deciding = null
    })
    deciding = request
  }
  return deciding
}

/** Отвечает ли напрямую хоть одна нода (выбор рабочих нод кэшируется). */
async function nodesAnswer(): Promise<boolean> {
  return directNodes(true).then(
    (hosts) => hosts.length > 0,
    () => false
  )
}

async function decide(version: number, tor: boolean): Promise<ConnectionRoute> {
  // Устройство без сети: ни прокси, ни 47 нод не пингуем и ничего не решаем —
  // решит первый запрос после возврата сети (autoRoute остаётся пустым).
  if (isOfflineNow()) return setRoute('proxy')
  // Give healthy proxies a head start, but don't serialize two timeouts.
  // A slow proxy remains eligible until a real node answers.
  const proxies = anyProxyAlive(PROXIES).catch(() => undefined)
  let timer: ReturnType<typeof setTimeout> | undefined
  const slow = new Promise<'slow'>((resolve) => {
    timer = setTimeout(() => resolve('slow'), tor ? 5000 : 1200)
  })
  const initial = await Promise.race([proxies, slow])
  clearTimeout(timer)
  if (version !== epoch) throw new DOMException('Route changed', 'AbortError')
  if (initial === undefined || isOfflineNow()) return setRoute('proxy')
  let selected: ConnectionRoute = 'proxy'
  if (initial !== true) {
    const nodes = nodesAnswer()
    // Wait for the other side on failure, stop on the first success.
    const proxyResult = proxies.then((alive) =>
      alive === undefined ? 'cancelled' : alive ? 'proxy' : 'none'
    )
    const nodeResult = nodes.then((ok) => (ok ? 'direct' : 'none'))
    const winner = await Promise.race([
      proxyResult.then((result) => (result === 'none' ? nodeResult : result)),
      nodeResult.then((result) => (result === 'none' ? proxyResult : result)),
    ])
    if (version !== epoch) throw new DOMException('Route changed', 'AbortError')
    if (winner === 'cancelled') return setRoute('proxy')
    if (winner === 'direct') {
      selected = 'direct'
      connectionState.reason = initial === 'slow' ? 'proxySlow' : 'proxyFailed'
    } else if (winner === 'none') connectionState.reason = 'unreachable'
  }
  autoRoute = selected
  if (autoRoute === 'direct') startRecheck()
  return setRoute(autoRoute)
}

/** Может ли запрос уйти к нодам, если прокси не отвечают: «Авто», в приложении, с сохранением выбора Tor. */
export async function mayFallBackToDirect(): Promise<boolean> {
  return (
    connectionState.mode === 'auto' &&
    isNodeLinkAvailable() &&
    ['tor', 'direct'].includes(await torRoutingMode())
  )
}

/** Сбой сейчас ничего не говорит о прокси: приложение в фоне или сети нет. */
function failureDoesNotCount(): boolean {
  return (
    isAppInBackground() ||
    msSinceForeground() < WAKE_GRACE_MS ||
    globalThis.navigator?.onLine === false
  )
}

/**
 * Запрос не прошёл ни через один прокси (сбой сети, а не ответ ноды). В
 * режиме «Авто» дальше идём напрямую, если ноды отвечают; false — нельзя.
 */
export async function reportProxiesUnreachable(slow = false): Promise<boolean> {
  const version = epoch
  if (!(await mayFallBackToDirect()) || version !== epoch) return false
  if (autoRoute === 'direct') return true
  if (failureDoesNotCount() || !(await nodesAnswer())) return false
  // Пока спрашивали ноды, режим могли сменить, а другой запрос — уже уйти к ним.
  if (version !== epoch || connectionState.mode !== 'auto' || failureDoesNotCount()) return false
  autoRoute = 'direct'
  connectionState.reason = slow ? 'proxySlow' : 'proxyFailed'
  setRoute('direct')
  startRecheck()
  return true
}

export function setConnectionMode(mode: ConnectionMode): void {
  try {
    globalThis.localStorage?.setItem(MODE_KEY, mode)
  } catch {
    // не запомнится до перезапуска
  }
  connectionState.mode = mode
  resetRoute()
  void connectionRoute().catch(() => {})
}

const onOnline = () => void recheck()
let stopForeground: (() => void) | null = null

function startRecheck(): void {
  if (recheckTimer) return
  // Свёрнутое мобильное приложение прокси не пингует: сбой в фоне и так не в
  // счёт, а при возвращении перепроверим сразу (ниже).
  recheckTimer = setInterval(() => {
    if (!isMobileAppInBackground()) void recheck()
  }, RECHECK_MS)
  globalThis.addEventListener?.('online', onOnline)
  // Вернулись в приложение — сразу, не ждём таймера (на Android видимость
  // страницы меняется на секунды позже).
  stopForeground = onAppForeground(onOnline)
  connectionOf()?.addEventListener?.('change', onOnline)
}

function stopRecheck(): void {
  if (recheckTimer) clearInterval(recheckTimer)
  recheckTimer = null
  globalThis.removeEventListener?.('online', onOnline)
  stopForeground?.()
  stopForeground = null
  connectionOf()?.removeEventListener?.('change', onOnline)
}

/** Смена Wi-Fi на мобильную сеть и обратно (там, где браузер о ней сообщает). */
function connectionOf(): EventTarget | null {
  const nav = globalThis.navigator as (Navigator & { connection?: EventTarget }) | undefined
  return nav?.connection ?? null
}

/** Прокси снова отвечают — возвращаемся на них. */
export async function recheck(): Promise<void> {
  if (connectionState.mode !== 'auto' || autoRoute !== 'direct') {
    stopRecheck()
    return
  }
  if (rechecking) return
  rechecking = true
  const version = epoch
  try {
    if (!(await anyProxyAlive(PROXIES, true).catch(() => undefined)) || version !== epoch) return
    if (connectionState.mode !== 'auto' || autoRoute !== 'direct') return
    autoRoute = 'proxy'
    connectionState.reason = 'recovered'
    stopRecheck()
    setRoute('proxy')
  } finally {
    rechecking = false
  }
}

export function resetRoute() {
  epoch++
  invalidateReads()
  deciding = null
  connectionState.reason = null
  autoRoute = null
  stopRecheck()
}

onTorRouteChange(resetRoute)

export function resetConnectionRouteForTests(): void {
  stopRecheck()
  connectionState.reason = null
  autoRoute = null
  deciding = null
  rechecking = false
  listeners.clear()
  connectionState.route = null
  connectionState.mode = readMode()
}

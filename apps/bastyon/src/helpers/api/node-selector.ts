/**
 * Выбор живой прокси-ноды (health-aware sticky selection).
 *
 * Заменяет прежний слепой round-robin со стартом с фиксированного индекса
 * (исторически 4.pocketnet.app, который сейчас мёртв) + блокирующий Fibonacci-
 * backoff, который await-ился в начале КАЖДОГО запроса и копился на мёртвых
 * нодах. Из-за отсутствия таймаута у RPC-фетча запрос к мёртвой ноде висел до
 * сетевого таймаута ОС (~75с) — лента не грузилась.
 *
 * Поведение повторяет оригинал (pocketnet.gui js/lib/client/api.js):
 *   - на «холодном» старте параллельно пингуем ВСЕ прокси (POST /ping, короткий
 *     таймаут) и выбираем первую живую по порядку списка (get.working → wproxies[0]);
 *   - «липнем» к выбранной ноде: пока запросы к ней успешны, не перепингуем
 *     (доверие на TRUST_TTL_MS, как 120s ping-cache в оригинале);
 *   - при ошибке транспорта к текущей ноде сбрасываем её → следующий запрос
 *     перевыберет живую.
 *
 * Выбор кэшируется в localStorage, чтобы переживать перезагрузку страницы.
 */

import { spreadByNetwork, proxyGroup } from './network-diversity'
import { appFetch } from './fetch-strategies'
import { checkRoute, routeSignal, onTorRouteChange } from '@/helpers/tor/route-lifetime'
import { torRoute, isTorNotReadyError } from '@/helpers/tor/tor-gate'
import type { ServerEndpoint } from './rpc-retry'
import { isOfflineNow } from '@nextgen/pocketnet/network'

const STORAGE_KEY = 'bastyon_live_proxy'

/** Таймаут health-пинга одной ноды. */
const PROBE_TIMEOUT_MS = 4_000
/** Через Tor: новая цепочка до выхода — ещё несколько секунд. */
const TOR_PROBE_TIMEOUT_MS = 15_000

/** Сколько доверяем выбранной ноде без перепинга (как 120s ping-cache в оригинале). */
const TRUST_TTL_MS = 120_000

/** Сколько ждём ноды выше по списку, когда живая уже ответила. */
const PREFER_EARLIER_MS = 250

interface CurrentState {
  proxy: ServerEndpoint
  validatedAt: number
}

function hasLocalStorage(): boolean {
  return typeof window !== 'undefined' && !!window.localStorage
}

function readStored(): ServerEndpoint | null {
  if (!hasLocalStorage()) return null
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed.host === 'string' && typeof parsed.port === 'number') {
      return { host: parsed.host, port: parsed.port }
    }
  } catch {
    /* corrupted entry — игнорируем */
  }
  return null
}

function writeStored(proxy: ServerEndpoint | null): void {
  if (!hasLocalStorage()) return
  try {
    if (proxy) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(proxy))
    else window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* quota / disabled storage — не критично */
  }
}

// Восстановленную из localStorage ноду НЕ считаем валидированной (validatedAt=0):
// первый же запрос либо подтвердит её успехом, либо перевыберет.
let current: CurrentState | null = (() => {
  const stored = readStored()
  return stored ? { proxy: stored, validatedAt: 0 } : null
})()

/** Дедуп параллельных перевыборов: все ждут один и тот же probe-all. */
let selectionInFlight: Promise<ServerEndpoint[]> | null = null

function sameServer(a: ServerEndpoint, b: ServerEndpoint): boolean {
  return a.host === b.host && a.port === b.port
}

function setCurrent(proxy: ServerEndpoint): void {
  current = { proxy, validatedAt: Date.now() }
  writeStored(proxy)
}

/**
 * Health-пинг одной ноды: POST /ping с принудительным таймаутом через
 * AbortController. /ping у прокси лёгкий (≈0.4s) и отвечает 200 пока прокси жив.
 */
const active = new Map<string, Promise<boolean>>()
let generation = 0

function probe(server: ServerEndpoint, timeoutMs = PROBE_TIMEOUT_MS, verifyRpc = false) {
  const key = [server.host, server.port, timeoutMs, verifyRpc].join('|')
  const pending = active.get(key)
  if (pending) return pending
  const request = sendProbe(server, timeoutMs, verifyRpc).finally(() => {
    if (active.get(key) === request) active.delete(key)
  })
  active.set(key, request)
  return request
}

async function sendProbe(
  server: ServerEndpoint,
  timeoutMs: number,
  verifyRpc: boolean
): Promise<boolean> {
  // Под Tor таймаут считается с готовности Tor: раньше 4 с истекали, пока он
  // подключался, и на каждом запуске все прокси выходили мёртвыми.
  const route = routeSignal()
  const mode = await torRoute('ping', route)
  checkRoute(route)
  const controller = new AbortController()
  const timeoutId = setTimeout(
    () => controller.abort(),
    mode === 'tor' ? Math.max(TOR_PROBE_TIMEOUT_MS, timeoutMs) : timeoutMs
  )
  try {
    if (verifyRpc) {
      const res = await appFetch(
        'https://' + server.host + ':' + server.port + '/rpc/getnodeinfo',
        {
          method: 'POST',
          redirect: 'manual',
          credentials: 'omit',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ method: 'getnodeinfo', parameters: [] }),
          signal: controller.signal,
        }
      )
      if (!res.ok || res.redirected) return false
      const body = await res.json()
      if (body?.result !== 'success' || body.error) return false
      const info = body.data
      checkRoute(route)
      return (
        info?.chain === 'main' &&
        Number.isSafeInteger(info.lastblock?.height) &&
        info.lastblock.height > 0 &&
        typeof info.lastblock.hash === 'string' &&
        !!info.lastblock.hash
      )
    }
    const res = await appFetch(`https://${server.host}:${server.port}/ping`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json;charset=utf-8' },
      body: '{}',
      redirect: 'manual',
      credentials: 'omit',
      signal: controller.signal,
    })
    checkRoute(route)
    return res.ok && !res.redirected
  } catch (e) {
    checkRoute(route)
    if (isTorNotReadyError(e)) throw e
    return false
  } finally {
    clearTimeout(timeoutId)
  }
}

/**
 * Пингует все прокси параллельно, выбирает первую живую (по порядку списка) как
 * текущую и возвращает список, упорядоченный «живые → ещё не ответившие →
 * мёртвые» (мёртвые в хвосте как последняя надежда). Если живых нет —
 * возвращает исходный порядок.
 *
 * Мёртвых по таймауту не ждём: раньше выбор кончался, только когда отвалится
 * последняя, — до 4 с на каждом запуске, и лента всё это время не
 * запрашивалась. Ответила живая — ждём ещё немного тех, кто выше по списку, и
 * выбираем.
 */
async function probeAll(proxies: ServerEndpoint[]): Promise<ServerEndpoint[]> {
  const epoch = generation
  const results: (boolean | undefined)[] = proxies.map(() => undefined)
  await new Promise<void>((resolve, reject) => {
    let done = false
    let grace: ReturnType<typeof setTimeout> | null = null
    const finish = () => {
      done = true
      if (grace) clearTimeout(grace)
      resolve()
    }
    proxies.forEach((proxy, i) => {
      void probe(proxy).then((ok) => {
        results[i] = ok
        if (done) return
        // Как только все перед первой живой ответили, ждать остаток окна незачем.
        const first = results.findIndex((result) => result !== false)
        if (first === -1 || results[first] === true) finish()
        else if (ok && !grace) grace = setTimeout(finish, PREFER_EARLIER_MS)
      }, reject)
    })
  })
  const live = proxies.filter((_, i) => results[i] === true)
  const pending = proxies.filter((_, i) => results[i] === undefined)
  const dead = proxies.filter((_, i) => results[i] === false)

  if (epoch !== generation) throw new DOMException('Network changed', 'AbortError')
  if (live[0]) setCurrent(live[0])

  return live.length
    ? [
        ...spreadByNetwork(live, proxyGroup),
        ...spreadByNetwork(pending, proxyGroup),
        ...spreadByNetwork(dead, proxyGroup),
      ]
    : spreadByNetwork(proxies, proxyGroup)
}

/**
 * Возвращает прокси, упорядоченные «живая нода первой».
 *
 * - Если есть свежевалидированная текущая нода (в пределах TTL) — ставим её
 *   первой без перепинга, остальные следом (failover).
 * - Иначе — пингуем все параллельно и выбираем живую (с дедупом параллельных
 *   вызовов через `selectionInFlight`).
 */
export async function orderedProxies(proxies: ServerEndpoint[]): Promise<ServerEndpoint[]> {
  if (!proxies.length) return proxies

  if (current && Date.now() - current.validatedAt < TRUST_TTL_MS) {
    const cur = current.proxy
    const rest = proxies.filter((p) => !sameServer(p, cur))
    // Текущую ноду берём из списка (на случай если её уже нет в конфиге — тогда перевыбор).
    const stillInList = proxies.find((p) => sameServer(p, cur))
    if (stillInList) return spreadByNetwork([stillInList, ...rest], proxyGroup)
  }

  // Без сети пинговать некого: порядок как есть, выбор — когда сеть вернётся.
  if (isOfflineNow()) return proxies

  if (!selectionInFlight) {
    const request = probeAll(proxies).finally(() => {
      if (selectionInFlight === request) selectionInFlight = null
    })
    selectionInFlight = request
  }
  return selectionInFlight
}

/**
 * Отвечает ли хоть один прокси: true — с первым ответом, false — когда не
 * ответил никто (через PROBE_TIMEOUT_MS). Так режим «Авто» решает, идти ли к
 * нодам напрямую.
 */
export function anyProxyAlive(proxies: ServerEndpoint[], verifyRpc = false): Promise<boolean> {
  if (isOfflineNow()) return Promise.resolve(false)
  const epoch = generation
  return new Promise((resolve, reject) => {
    let found = false
    let left = proxies.length
    if (!left) {
      resolve(false)
      return
    }
    for (const proxy of proxies) {
      void probe(proxy, PROBE_TIMEOUT_MS, verifyRpc).then((ok) => {
        left -= 1
        if (epoch !== generation) return reject(new DOMException('Network changed', 'AbortError'))
        if (ok && !found) {
          found = true
          setCurrent(proxy)
          resolve(true)
        } else if (left === 0) resolve(false)
      }, reject)
    }
  })
}

/**
 * Пинг одного прокси со своим таймаутом (под Tor — не меньше TOR_PROBE_TIMEOUT_MS).
 * Для проверки связи (reachability): ей нужен запас на медленную сеть.
 */
export function pingProxy(server: ServerEndpoint, timeoutMs: number): Promise<boolean> {
  return probe(server, timeoutMs)
}

/** Нода, с которой сейчас работает приложение (для сведений в поддержку). */
export function currentProxy(): ServerEndpoint | null {
  return current?.proxy ?? null
}

/** Отметить ноду живой (успешный запрос) — продлевает доверие/стикинесс. */
export function markProxyAlive(server: ServerEndpoint): void {
  setCurrent(server)
}

/** Отметить ноду мёртвой (ошибка транспорта) — сбрасывает текущую, если это она. */
export function markProxyDead(server: ServerEndpoint): void {
  if (current && sameServer(current.proxy, server)) {
    current = null
    writeStored(null)
  }
}

export function forgetProxyHealth() {
  active.clear()
  current = null
  selectionInFlight = null
  generation++
}
onTorRouteChange(forgetProxyHealth)

/** Сброс состояния выбора (для тестов). */
export function resetProxySelection(): void {
  forgetProxyHealth()
  writeStored(null)
}

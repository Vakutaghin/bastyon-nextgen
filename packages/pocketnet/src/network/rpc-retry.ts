// The host supplies the current ordering. Health probes are optional and
// only affect this pass. No server is removed from future selections.
import { isLogicError, isTimeout500 } from './rpc-errors'
import { isOfflineNow, OfflineError } from './offline'
export interface ProbeRound {
  readonly any: Promise<boolean>
  localError?(): unknown
  known(server: ServerEndpoint): boolean | undefined
}
export interface ProxyPolicy {
  orderedProxies(servers: ServerEndpoint[]): Promise<ServerEndpoint[]> | ServerEndpoint[]
  markProxyAlive(server: ServerEndpoint): void
  markProxyDead?(server: ServerEndpoint): void
  noteReachable?(): void
  isLocalError?(error: unknown): boolean
  health?: {
    LIVENESS_AFTER_MS: number
    SUSPECT_AFTER_MS: number
    proxyAnswers(server: ServerEndpoint, started: number): Promise<boolean | undefined>
    probeRound(servers: ServerEndpoint[], started: number): ProbeRound
  }
}

export interface ServerEndpoint {
  host: string
  port: number
}

export interface RetryWithBackoffOptions<P, R> {
  signal?: AbortSignal
  servers: ServerEndpoint[]
  /**
   * Колбэк выполнения запроса к конкретному серверу. `signal` обрывает запрос:
   * прокси не ответил на пинг.
   */
  request: (params: P, host: string, port: number, signal?: AbortSignal) => Promise<R>
  /** Для RPC — выбрасывать `LogicError` сразу. Для HTTP — пытаемся другой сервер. */
  isLogicErrorThrowable?: boolean
  /** Имя протокола для сообщения «All ... servers failed» (RPC / HTTP). */
  protocolName: 'RPC' | 'HTTP'
  /** Сколько ответов «нода не успела» терпеть (по умолчанию MAX_NODE_TIMEOUTS). */
  maxNodeTimeouts?: number
}

/**
 * Ошибка в списке `allErrors`: объект ноды оборачиваем в Error, сохраняя текст
 * и `httpStatus`, — по ним видно, что не успела нода (`isNodeTimeout`).
 */
function toError(error: unknown): Error {
  if (error instanceof Error) return error
  const shape = (error ?? {}) as {
    message?: unknown
    error?: { message?: unknown }
    httpStatus?: unknown
  }
  const message = shape.message ?? shape.error?.message
  const wrapped = new Error(typeof message === 'string' ? message : String(error)) as Error & {
    httpStatus?: unknown
  }
  if (shape.httpStatus !== undefined) wrapped.httpStatus = shape.httpStatus
  return wrapped
}

/** Сколько ответов «нода не успела» (HTTP-500 с timeout) терпеть, прежде чем сдаться. */
const MAX_NODE_TIMEOUTS = 2

/** Перебор кончился, потому что на пинг не ответил ни один прокси. */
export function noProxyAnswered(error: unknown): boolean {
  return (error as { noProxyAnswered?: unknown } | null)?.noProxyAnswered === true
}

/** Хвост очереди: ответившие на пинг — первыми, промолчавшие — в конец. */
function answeredFirst(queue: ServerEndpoint[], from: number, round: ProbeRound): void {
  const rank = (server: ServerEndpoint) => {
    const known = round.known(server)
    return known === true ? 0 : known === undefined ? 1 : 2
  }
  const rest = queue.slice(from).sort((a, b) => rank(a) - rank(b))
  queue.splice(from, rest.length, ...rest)
}

export async function retryWithBackoff<P, R>(
  params: P,
  opts: RetryWithBackoffOptions<P, R>,
  policy: ProxyPolicy
): Promise<R> {
  const {
    servers,
    request,
    isLogicErrorThrowable = false,
    protocolName,
    maxNodeTimeouts = MAX_NODE_TIMEOUTS,
  } = opts

  if (!servers || servers.length === 0) {
    throw new Error(`No ${protocolName} servers available`)
  }

  // Живая нода первой (с health-пингом на холодном старте), мёртвые в хвосте.
  // Копия: очередь переставляется, а список может быть общим (servers.json).
  if (opts.signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
  const queue = [...(await policy.orderedProxies(servers))]
  const health = policy.health
  const lastError: Error[] = []
  let nodeTimeouts = 0
  let silent = false
  /**
   * Круг пинга после последнего сбоя. Через `as`: иначе TS сужает его до
   * null и не видит присваивания в catch внутри цикла.
   */
  let round = null as ProbeRound | null

  for (let i = 0; i < queue.length; i++) {
    const server = queue[i]!
    // Промолчал на пинг после сбоя — в этом переборе не спрашиваем: висящий
    // прокси стоил 13–30 с на попытку (4.pocketnet.app, замер 11.11), а его
    // «Request canceled» затирал настоящую причину. Пинг ещё идёт — спрашиваем.
    if (round?.known(server) === false) continue
    const startedAt = Date.now()
    if (opts.signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    const controller = new AbortController()
    const cancel = () => controller.abort()
    opts.signal?.addEventListener('abort', cancel)
    let suspect: ReturnType<typeof setTimeout> | undefined
    // Ждём дольше LIVENESS_AFTER_MS — пингуем этот прокси: молчит — обрываем.
    const liveness =
      health &&
      setTimeout(() => {
        suspect = setTimeout(
          () => void health.probeRound(servers, startedAt),
          health.SUSPECT_AFTER_MS
        )
        void health.proxyAnswers(server, startedAt).then((ok) => {
          clearTimeout(suspect)
          if (ok === false) controller.abort()
        })
      }, health.LIVENESS_AFTER_MS)
    try {
      const result = await request(params, server.host, server.port, controller.signal)
      if (opts.signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
      policy.noteReachable?.()
      policy.markProxyAlive(server)
      return result
    } catch (error) {
      // A caller ending a visit says nothing about proxy health.
      if (opts.signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
      if (policy.isLocalError?.(error)) throw error
      const status = (error as { httpStatus?: number } | null)?.httpStatus
      if (status === 401 || status === 403 || status === 429) throw error
      // Для RPC: «логическая» ошибка ноды (валидация, дубль и т.п.) — другие
      // серверы дадут тот же ответ, не перебираем. Исключение — HTTP-500 с
      // timeout в теле: сетевой сбой под видом кода ошибки, продолжаем перебор.
      if (isLogicErrorThrowable && isLogicError(error) && !isTimeout500(error)) {
        policy.noteReachable?.()
        throw error
      }

      // Сеть пропала посреди перебора: прокси не виноват, остальные не спрашиваем.
      if (isOfflineNow()) throw new OfflineError(protocolName)
      lastError.push(toError(error))
      if (isTimeout500(error)) {
        // Прокси ответил — не успела нода за ним (тяжёлый SQL: лента на редком
        // языке). Прокси живой, а другой прокси спросит другую ноду — но не
        // все подряд: на корейской ленте каждая думала 11–13 с, и запрос
        // висел полторы минуты, а прокси помечались мёртвыми.
        policy.noteReachable?.()
        policy.markProxyAlive(server)
        if (++nodeTimeouts >= maxNodeTimeouts) break
        continue
      }
      policy.markProxyDead?.(server)
      // Остальных спрашиваем, только если кто-то ответил на пинг (начатый
      // уже после этой попытки), — первыми ответивших. Молчат все — связи нет
      // (или прокси недоступны): не ждём таймаута каждого.
      if (!health) continue
      round = health.probeRound(servers, startedAt)
      if (!(await round.any)) {
        if (opts.signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
        const local = round.localError?.()
        if (local) throw local
        silent = true
        break
      }
      answeredFirst(queue, i + 1, round)
    } finally {
      opts.signal?.removeEventListener('abort', cancel)
      clearTimeout(liveness)
      clearTimeout(suspect)
    }
  }

  // Первым спрашивался прокси, который считался живым: его ошибка обычно и
  // есть причина. Последняя — часто от мёртвого прокси из хвоста очереди, и
  // по ней одной причину было не понять («Request canceled» висящего 4-го).
  const first = lastError[0]
  const last = lastError[lastError.length - 1]
  const firstPart =
    first && first.message !== last?.message ? `. First error: ${first.message}` : ''
  const errorMessage = `All ${protocolName} servers failed. Last error: ${last?.message ?? 'unknown error'}${firstPart}`
  const combinedError = new Error(errorMessage) as Error & {
    allErrors: Error[]
    noProxyAnswered?: true
  }
  combinedError.allErrors = lastError
  if (silent) combinedError.noProxyAnswered = true
  throw combinedError
}

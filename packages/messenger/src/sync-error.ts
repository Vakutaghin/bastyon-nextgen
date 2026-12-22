// Только известные коды и категории. Текст исключения, URL, тело ответа и
// произвольные errcode могут содержать данные аккаунта или секреты.
export type SyncErrorKind = 'network' | 'timeout' | 'token' | 'server' | 'tor' | 'unknown'
export type MatrixStage = 'login' | 'availability' | 'register' | 'init' | 'sync'

export interface SyncErrorReason {
  kind: SyncErrorKind
  status?: number
  code?: string
  detail: string
}

export interface MatrixFailure extends SyncErrorReason {
  stage: MatrixStage
  retryAfterMs?: number
}

const knownCodes = new Set([
  'M_FORBIDDEN',
  'M_LIMIT_EXCEEDED',
  'M_USER_IN_USE',
  'M_UNKNOWN_TOKEN',
  'M_USER_DEACTIVATED',
  'M_UNKNOWN',
  'M_UNAUTHORIZED',
  'M_NOT_FOUND',
  'M_MISSING_TOKEN',
  'M_RESOURCE_LIMIT_EXCEEDED',
  'M_INVALID_USERNAME',
  'M_UNRECOGNIZED',
  'M_BAD_JSON',
  'M_MISSING_PARAM',
  'M_INVALID_PARAM',
])

interface ErrorLike {
  name?: string
  message?: string
  httpStatus?: number
  errcode?: string
  getRetryAfterMs?: () => number | null
}

export function syncErrorReason(error: unknown): SyncErrorReason {
  const e = (error && typeof error === 'object' ? error : {}) as ErrorLike
  const http = e.httpStatus
  const status =
    typeof http === 'number' && Number.isInteger(http) && http >= 100 && http <= 599
      ? http
      : undefined
  const code = e.errcode && knownCodes.has(e.errcode) ? e.errcode : undefined
  if (status || code) {
    const detail = [status && 'HTTP ' + status, code].filter(Boolean).join(' ')
    return { kind: code === 'M_UNKNOWN_TOKEN' ? 'token' : 'server', status, code, detail }
  }
  const message = typeof e.message === 'string' ? e.message.slice(0, 240) : ''
  if (
    e.name === 'TorNotReadyError' ||
    /Tor is enabled|Tor was turned off|tor_not_ready/.test(message)
  )
    return { kind: 'tor', detail: 'tor' }
  if (
    e.name === 'AbortError' ||
    e.name === 'TimeoutError' ||
    /SocketTimeoutException/.test(message)
  ) {
    const phase = /SocketTimeoutException: timer=(connect|write|read)\b/.exec(message)?.[1]
    return { kind: 'timeout', detail: phase ? 'timeout timer=' + phase : 'timeout' }
  }
  if (e.name === 'ConnectionError' || /Failed to fetch|NetworkError|Load failed/i.test(message)) {
    const cause = /UnknownHostException|ENOTFOUND|ERR_NAME_NOT_RESOLVED/.test(message)
      ? 'dns'
      : /SSLHandshakeException|CertPathValidatorException|ERR_CERT_|invalid peer certificate/.test(
            message
          )
        ? 'tls'
        : /ECONNREFUSED|ERR_CONNECTION_REFUSED|ConnectException/.test(message)
          ? 'refused'
          : 'network'
    return { kind: 'network', detail: cause }
  }
  const name = [
    'TypeError',
    'RangeError',
    'QuotaExceededError',
    'InvalidStateError',
    'SecurityError',
  ].find((n) => n === e.name)
  return { kind: 'unknown', detail: name ?? 'unknown' }
}

export function matrixFailure(stage: MatrixStage, error: unknown): MatrixFailure {
  const reason = syncErrorReason(error)
  const failure: MatrixFailure = { stage, ...reason }
  if (reason.status === 429 || reason.code === 'M_LIMIT_EXCEEDED') {
    try {
      // SDK читает Retry-After и старое поле retry_after_ms.
      const delay = (error as ErrorLike).getRetryAfterMs?.()
      if (delay && Number.isSafeInteger(delay) && delay > 0 && delay <= 2_147_483_647)
        failure.retryAfterMs = delay
    } catch {
      // Некорректное значение - обычное расписание повторов.
    }
  }
  return failure
}

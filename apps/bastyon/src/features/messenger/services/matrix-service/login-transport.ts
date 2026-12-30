import type { MatrixFailure } from '@nextgen/messenger/sync-error'
import { routeSignal } from '@/helpers/tor/route-lifetime'
import { TorNotReadyError } from '@/helpers/tor/tor-gate'
import { raceWithAbort } from '@/helpers/api/request-tor'
import { matrixFetch } from '@/helpers/api/request'
import { MATRIX_LOGIN_TIMEOUT, MATRIX_TOR_LOGIN_TIMEOUT } from '../../lib/matrix-timeouts'

// Согласовано с vendor/tauri-plugin-http/src/matrix_error.rs. Только короткий
// код и числовой код ОС. Не копируем в отчет строки IPC даже частично.
const sendCauses = new Set([
  'dns',
  'tcp',
  'connect',
  'certificate',
  'tls',
  'refused',
  'reset',
  'aborted',
  'unreachable',
  'denied',
  'broken_pipe',
  'timeout',
  'dns_timeout',
  'tcp_timeout',
  'connect_timeout',
  'unknown',
])

function nativeSendFailure(error: string) {
  const match = /^matrix-send:([a-z_]+)(?::([0-9]{1,5}))?$/.exec(error)
  if (!match || !sendCauses.has(match[1]!)) return
  const cause = match[1]!
  const os = match[2] && Number(match[2]) <= 65535 ? ' os=' + Number(match[2]) : ''
  return { detail: ' phase=send cause=' + cause + os, timeout: cause.endsWith('timeout') }
}

// Старые версии plugin-http возвращают только этап и URL.
function nativePhase(error: string) {
  if (error.startsWith('error sending request')) return ' phase=send'
  if (error.startsWith('url not allowed on the configured scope:')) return ' phase=scope'
  if (error.startsWith('error following redirect')) return ' phase=redirect'
  return ''
}

/**
 * SDK запускает localTimeoutMs до fetchFn, когда Tor может еще подключаться.
 * У torRoute свой предел ожидания. Таймер каждого запроса входа, проверки
 * имени и регистрации запускаем только после выбора маршрута.
 */
export function createLoginTransport(
  session: AbortSignal,
  report?: (reason: MatrixFailure) => void
) {
  let timing = ''
  const onFailure = (reason: MatrixFailure) => {
    if (
      !['login', 'availability', 'register'].includes(reason.stage) ||
      !['timeout', 'network', 'tor', 'server'].includes(reason.kind)
    )
      return report?.(reason)
    report?.({ ...reason, detail: reason.detail + timing })
  }

  const fetchFn = async (input: RequestInfo | URL, init?: RequestInit) => {
    const controller = new AbortController()
    const abort = () => controller.abort()
    const lifetime = routeSignal()
    const waitingSince = Date.now()
    let sentAt: number | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let deadline = false
    let phase = ''
    let route: 'tor' | 'direct' | undefined
    // После смены аккаунта временный клиент еще может отзывать поздний вход.
    const logout = new URL(
      input instanceof Request ? input.url : input,
      window.location.href
    ).pathname.endsWith('/logout')
    const waiting = logout ? undefined : session
    if (waiting?.aborted || init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    waiting?.addEventListener('abort', abort)
    init?.signal?.addEventListener('abort', abort)
    try {
      const response = await matrixFetch(
        input,
        { ...init, signal: controller.signal },
        {
          onRoute(selected) {
            // Уже отправленный POST может создать сессию. Дочитаем ответ для отзыва.
            waiting?.removeEventListener('abort', abort)
            if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError')
            route = selected
            sentAt = Date.now()
            timer = setTimeout(
              () => {
                deadline = true
                abort()
              },
              route === 'tor' ? MATRIX_TOR_LOGIN_TIMEOUT : MATRIX_LOGIN_TIMEOUT
            )
          },
        }
      )
      // В Tauri fetch завершается уже на заголовках. Дочитываем короткий JSON
      // под тем же таймером, пока SDK еще обрабатывает ошибки как сетевые.
      if (!response.body) return response
      try {
        const body = await raceWithAbort(response.arrayBuffer(), controller.signal)
        return new Response(body, response)
      } catch {
        phase = ' phase=body'
        // Даже при обрыве тела сохраняем HTTP-статус и Retry-After.
        if (response.status === 429 || response.status >= 500) return new Response(null, response)
        throw new Error('Failed to read Matrix response')
      }
    } catch (error) {
      if (lifetime.aborted && !deadline) throw new TorNotReadyError('off')
      if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError')
      // SDK сохраняет AbortError, но теряет имя TimeoutError при обертке.
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new DOMException('Timeout', 'AbortError')
      }
      if (typeof error === 'string') {
        const failure = route === 'direct' ? nativeSendFailure(error) : undefined
        phase = failure?.detail ?? nativePhase(error)
        if (failure?.timeout) throw new DOMException('Timeout', 'AbortError')
        throw new DOMException('Failed to fetch', 'NetworkError')
      }
      throw error
    } finally {
      clearTimeout(timer)
      init?.signal?.removeEventListener('abort', abort)
      waiting?.removeEventListener('abort', abort)
      const elapsed = Math.max(0, Date.now() - (sentAt ?? waitingSince))
      const timerLabel = deadline ? ' timer=login' : ''
      timing = route
        ? `${phase} route=${route} request=${elapsed}ms${timerLabel}`
        : ` route=tor wait=${elapsed}ms`
    }
  }
  return { fetchFn, onFailure }
}

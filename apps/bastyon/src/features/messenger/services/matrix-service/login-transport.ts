import type { MatrixFailure } from '@nextgen/messenger/sync-error'
import { routeSignal } from '@/helpers/tor/route-lifetime'
import { TorNotReadyError } from '@/helpers/tor/tor-gate'
import { matrixFetch } from '@/helpers/api/request'
import { MATRIX_LOGIN_TIMEOUT, MATRIX_TOR_LOGIN_TIMEOUT } from '../../lib/matrix-timeouts'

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
      return await matrixFetch(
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
    } catch (error) {
      if (lifetime.aborted && !deadline) throw new TorNotReadyError('off')
      throw error
    } finally {
      clearTimeout(timer)
      init?.signal?.removeEventListener('abort', abort)
      waiting?.removeEventListener('abort', abort)
      const elapsed = Math.max(0, Date.now() - (sentAt ?? waitingSince))
      timing = route
        ? ' route=' + route + ' request=' + elapsed + 'ms' + (deadline ? ' timer=login' : '')
        : ' route=tor wait=' + elapsed + 'ms'
    }
  }
  return { fetchFn, onFailure }
}

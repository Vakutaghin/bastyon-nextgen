/**
 * Глобальный QueryClient для Vue Query
 * Экспортируется отдельно, чтобы избежать циклических зависимостей
 */

import { isTorNotReadyError } from '@/helpers/tor/tor-gate'
import { finalReadFailure } from '@/helpers/api/read-budget'
import { QueryClient } from '@tanstack/vue-query'
import { isOfflineError } from '@nextgen/pocketnet/network'
import { isUnreachableError, onNetworkBack } from '@/helpers/api/reachability'

const MINUTE_MS = 60 * 1000
const QUERY_STALE_TIME_MS = 5 * MINUTE_MS
const QUERY_GC_TIME_MS = 10 * MINUTE_MS
const QUERY_RETRY_COUNT = 2

/**
 * Повтор упавшего запроса. Без сети не повторяем: OfflineError придёт снова
 * через миг, а экран лишние три секунды ждал бы повторов, прежде чем показать
 * «Нет сети» или сохранённую ленту. Так же — когда сеть есть, а прокси не
 * отвечают на пинг (UnreachableError). Связь вернётся — повторит слушатель ниже.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  return (
    !isTorNotReadyError(error) &&
    !isOfflineError(error) &&
    !finalReadFailure(error) &&
    !isUnreachableError(error) &&
    failureCount < QUERY_RETRY_COUNT
  )
}

export function resumeTorQueries() {
  return queryClient.refetchQueries(
    {
      type: 'active',
      predicate: ({ state }) =>
        state.status === 'error' &&
        (isTorNotReadyError(state.error) || state.error?.name === 'AbortError'),
    },
    { cancelRefetch: false }
  )
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: QUERY_STALE_TIME_MS,
      gcTime: QUERY_GC_TIME_MS,
      retry: shouldRetryQuery,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
    mutations: {
      // An interrupted write may have succeeded. Only explicitly idempotent
      // mutations can opt in to retries.
      retry: false,
    },
  },
})

// Запрос упал без сети — сеть вернулась, повторяем сами. TanStack повторяет
// при переподключении, только если сам видел «сети нет → есть», а при запуске
// без сети он считает, что сеть есть (onlineManager начинает с true), и лента
// оставалась с ошибкой до нажатия «Повторить». «Сеть есть, интернета нет»
// TanStack не видит вовсе: туда — по ответу прокси (reachability).
if (typeof window !== 'undefined') {
  onNetworkBack(() => {
    void queryClient.refetchQueries(
      { type: 'active', predicate: (query) => query.state.status === 'error' },
      { cancelRefetch: false }
    )
  })
}

/** Отдельный сигнал на каждый маршрут, в том числе при смене мостов. */
let active = new AbortController()
const listeners = new Set<() => void>()

export function changeTorRoute(): void {
  const previous = active
  active = new AbortController()
  previous.abort()
  for (const listener of [...listeners]) {
    try {
      listener()
    } catch {
      // Остальные источники тоже должны остановиться.
    }
  }
}

export function onTorRouteChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function routeSignal(): AbortSignal {
  return active.signal
}

export function checkRoute(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Route changed', 'AbortError')
}

/** На старых WebView без AbortSignal.any снимаем обе подписки после ответа. */
export async function withRoute<T>(
  signal: AbortSignal | null | undefined,
  run: (combined: AbortSignal) => Promise<T>
): Promise<T> {
  const route = active.signal
  if (signal?.aborted) return run(signal)
  if (typeof AbortSignal.any === 'function')
    return run(AbortSignal.any(signal ? [signal, route] : [route]))
  const controller = new AbortController()
  const abort = () => controller.abort()
  route.addEventListener('abort', abort)
  signal?.addEventListener('abort', abort)
  try {
    return await run(controller.signal)
  } finally {
    route.removeEventListener('abort', abort)
    signal?.removeEventListener('abort', abort)
  }
}

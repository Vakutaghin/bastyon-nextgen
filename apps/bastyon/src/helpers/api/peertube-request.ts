import { appFetch } from './request'
import { raceWithAbort } from './request-tor'

// Таймер действует и во время чтения тела, даже если транспорт игнорирует abort.
export async function readPeerTube<T>(
  url: string,
  init: RequestInit,
  read: (response: Response) => Promise<T>,
  timeoutMs = 10_000
): Promise<T> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  init.signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, timeoutMs)
  try {
    const response = await raceWithAbort(
      appFetch(url, { ...init, signal: controller.signal }),
      controller.signal
    )
    return await raceWithAbort(read(response), controller.signal)
  } finally {
    clearTimeout(timer)
    init.signal?.removeEventListener('abort', abort)
  }
}

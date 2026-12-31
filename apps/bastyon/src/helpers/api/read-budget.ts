import { readSignal } from './direct-nodes/connection-state'
import { checkRoute } from '@/helpers/tor/route-lifetime'

export class ReadDeadlineError extends Error {
  override readonly name = 'ReadDeadlineError'
  constructor() {
    super('RPC read deadline exceeded')
  }
}

// A subscriber can stop waiting without cancelling a shared selection for other readers.
export async function bounded<T>(
  parent: AbortSignal,
  ms: number,
  run: (signal: AbortSignal) => Promise<T>,
  reserve?: () => Promise<boolean>
): Promise<T> {
  checkRoute(parent)
  const network = readSignal()
  const controller = new AbortController()
  const cancel = () => controller.abort()
  parent.addEventListener('abort', cancel, { once: true })
  network.addEventListener('abort', cancel, { once: true })
  // Не обрываем медленный, но единственный маршрут, пока нет замены.
  const timer = setTimeout(() => {
    if (!reserve) cancel()
    else
      void reserve().then(
        (ready) => {
          if (ready) cancel()
        },
        () => {}
      )
  }, ms)
  try {
    const interrupted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener(
        'abort',
        () =>
          reject(
            parent.aborted || network.aborted
              ? new DOMException('Cancelled', 'AbortError')
              : new ReadDeadlineError()
          ),
        { once: true }
      )
    })
    return await Promise.race([run(controller.signal), interrupted])
  } finally {
    clearTimeout(timer)
    network.removeEventListener('abort', cancel)
    parent.removeEventListener('abort', cancel)
  }
}

export function finalReadFailure(error: unknown): boolean {
  const e = error as {
    nodesUnavailable?: boolean
    name?: string
    httpStatus?: number
    allErrors?: unknown[]
  } | null
  return (
    !!e?.nodesUnavailable ||
    e?.name === 'ReadDeadlineError' ||
    e?.name === 'NodeConsensusError' ||
    e?.name === 'NoDirectNodesError' ||
    !!e?.allErrors?.length ||
    [401, 403, 429].includes(e?.httpStatus ?? 0)
  )
}

import { raceWithAbort } from '@/helpers/api/request-tor'

const sessions = new WeakMap<object, AbortSignal>()
export function bindSession(client: object, signal: AbortSignal) {
  sessions.set(client, signal)
}
export function clientSignal(client: object) {
  return sessions.get(client)
}

// A session cancellation and a caller cancellation have the same effect.
// Avoid AbortSignal.any: older WebViews don't have it.
export function deadline(...signals: (AbortSignal | null | undefined)[]) {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const abort = () => controller.abort()
  for (const signal of signals) {
    if (signal?.aborted) abort()
    else signal?.addEventListener('abort', abort, { once: true })
  }
  return {
    signal: controller.signal,
    arm(ms: number) {
      clearTimeout(timer)
      timer = setTimeout(abort, ms)
    },
    wait<T>(p: Promise<T>) {
      return raceWithAbort(p, controller.signal)
    },
    close() {
      clearTimeout(timer)
      for (const signal of signals) signal?.removeEventListener('abort', abort)
    },
  }
}

type Route = 'tor' | 'direct'
type RoutedFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
  opts?: { onRoute: (route: Route) => void }
) => Promise<Response>

export function sessionFetch(
  fetcher: RoutedFetch,
  session: AbortSignal,
  journaled: typeof fetch = fetcher
): typeof fetch {
  return async (input, init) => {
    const path = (
      typeof input === 'string' ? input : 'url' in input ? input.url : input.href
    ).split(/[?#]/)[0]!
    if (/\/_matrix\/client\/(?:r0|v3)\/logout$/.test(path)) return fetcher(input, init)
    if (session.aborted) throw new DOMException('Stopped', 'AbortError')
    const job = deadline(session, init?.signal)
    const versions = path.endsWith('/_matrix/client/versions')
    // The SDK awaits this lookup before both ringing and placing a call.
    // Bound the full response, including a stalled body, so ICE can proceed.
    const turn = /\/_matrix\/client\/(?:r0|v3)\/voip\/turnServer$/.test(path)
    if (turn) job.arm(5000)
    try {
      // Keep the SDK abort signal connected throughout sync-journal's read of the body.
      if (!versions && !turn)
        return await job.wait(journaled(input, { ...init, signal: job.signal }))
      const res = await job.wait(
        fetcher(
          input,
          { ...init, signal: job.signal },
          {
            onRoute(route) {
              if (!turn) job.arm(route === 'tor' ? 60000 : 30000)
            },
          }
        )
      )
      if (!res.body) return res
      // Both probes can fall back to the SDK defaults.
      const bytes = await job.wait(res.arrayBuffer())
      return new Response(bytes, {
        status: res.status,
        statusText: res.statusText,
        headers: res.headers,
      })
    } finally {
      job.close()
    }
  }
}

import { it, expect, vi } from 'vitest'
import { sessionFetch } from './lifetime'
import { startIndexedDbStore } from './transport'

it('times out the body, then rejects new requests from the stopped client except logout', async () => {
  vi.useFakeTimers()
  try {
    const session = new AbortController()
    const fetcher = vi.fn(
      async (
        _input: RequestInfo | URL,
        _init?: RequestInit,
        opts?: { onRoute: (route: 'direct' | 'tor') => void }
      ) => {
        opts?.onRoute('direct')
        return new Response(new ReadableStream())
      }
    )
    const fetch = sessionFetch(fetcher, session.signal)
    const probe = expect(fetch('/_matrix/client/versions')).rejects.toMatchObject({
      name: 'AbortError',
    })
    await vi.advanceTimersByTimeAsync(30001)
    await probe
    session.abort()
    await expect(fetch('/_matrix/client/v3/sync')).rejects.toMatchObject({ name: 'AbortError' })
    await fetch('/_matrix/client/v3/logout')
    expect(fetcher).toHaveBeenCalledTimes(2)
  } finally {
    vi.useRealTimers()
  }
})

it('uses memory when IndexedDB hangs and closes a late open', async () => {
  vi.useFakeTimers()
  try {
    let finish!: () => void
    const store = {
      startup: () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
      destroy: vi.fn(async () => {}),
    }
    const opened = startIndexedDbStore(store as never)
    await vi.advanceTimersByTimeAsync(15001)
    expect(await opened).toBe(false)
    finish()
    await Promise.resolve()
    expect(store.destroy).toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})

it('bounds TURN lookup even if the body stalls or the transport ignores cancellation', async () => {
  vi.useFakeTimers()
  try {
    for (const read of [
      async () => new Response(new ReadableStream()),
      () => new Promise<Response>(() => {}),
    ]) {
      const fetch = sessionFetch(read, new AbortController().signal)
      const timedOut = expect(fetch('/_matrix/client/v3/voip/turnServer')).rejects.toMatchObject({
        name: 'AbortError',
      })
      await vi.advanceTimersByTimeAsync(5000)
      await timedOut
    }
  } finally {
    vi.useRealTimers()
  }
})

import { afterEach, expect, it, vi } from 'vitest'
import { probeContent } from './ipfs-download'

const transport = vi.hoisted(() => vi.fn())
vi.mock('@/helpers/api/fetch-strategies', () => ({
  getTauriFetch: async () => transport,
  appFetch: transport,
}))

const url = 'http://127.0.0.1:8080/ipfs/test'
afterEach(() => {
  transport.mockReset()
  vi.useRealTimers()
})

it('does not start a probe for a closed viewer', async () => {
  const closed = new AbortController()
  closed.abort()
  await expect(probeContent(url, 50, closed.signal)).resolves.toBeNull()
  expect(transport).not.toHaveBeenCalled()
})

it('stops waiting even when the transport ignores abort', async () => {
  vi.useFakeTimers()
  transport.mockImplementation(() => new Promise(() => {}))
  const done = vi.fn()
  const result = probeContent(url, 50).then(done)
  await vi.advanceTimersByTimeAsync(50)
  expect(done).toHaveBeenCalledWith(null)
  await result
  expect(vi.getTimerCount()).toBe(0)
})

it('releases the viewer listener and response after reading headers', async () => {
  const viewer = new AbortController()
  const remove = vi.spyOn(viewer.signal, 'removeEventListener')
  transport.mockResolvedValue(new Response('', { headers: { 'content-type': 'image/png' } }))
  await expect(probeContent(url, 500, viewer.signal)).resolves.toMatchObject({
    contentType: 'image/png',
  })
  expect(remove).toHaveBeenCalledWith('abort', expect.any(Function))
  expect(transport.mock.calls[0]![1].signal.aborted).toBe(true)
})

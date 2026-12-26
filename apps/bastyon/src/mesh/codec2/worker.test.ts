// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { decodeVoice } from './index'
import { mimeOf } from './frames'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it.each(['cancel', 'timeout', 'failure'])('releases the decoder and timer on %s', async (cause) => {
  vi.useFakeTimers()
  const terminate = vi.fn()
  let started!: () => void
  const ready = new Promise<void>((resolve) => {
    started = resolve
  })
  let fail!: () => void
  vi.stubGlobal(
    'Worker',
    class {
      terminate = terminate
      onerror!: () => void
      postMessage() {
        fail = this.onerror
        started()
      }
    }
  )
  const ctrl = new AbortController()
  const voice = new Blob([new Uint8Array(6)], { type: mimeOf(2400) })
  const result = expect(decodeVoice(voice, ctrl.signal)).rejects.toThrow(
    cause === 'cancel' ? 'Cancelled' : 'Codec2'
  )
  await ready
  if (cause === 'cancel') ctrl.abort()
  else if (cause === 'timeout') vi.advanceTimersByTime(30000)
  else fail()
  await result
  expect(terminate).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

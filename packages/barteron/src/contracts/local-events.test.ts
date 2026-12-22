import { afterEach, expect, it, vi } from 'vitest'
import { createLocalEvents } from './local-events'

afterEach(() => {
  vi.useRealTimers()
})
it('notifies once on confirmation and stops checking a settled action', async () => {
  vi.useFakeTimers()
  const visit = new AbortController()
  const read = vi.fn(async () => [{ id: 'test', completed: true }])
  const events = createLocalEvents(read, () => 'PTest', visit.signal)
  const action = vi.fn(),
    block = vi.fn(),
    balance = vi.fn()
  events.on('action', action)
  events.on('block', block)
  events.on('balance', balance)
  events.track({ id: 'test', stage: 'unknown' })
  expect(balance).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(60000)
  expect(read).toHaveBeenCalledTimes(1)
  expect(action).toHaveBeenCalledWith({ id: 'test', completed: true })
  expect(block).toHaveBeenCalledOnce()
  expect(balance).toHaveBeenCalledTimes(2)
  visit.abort()
})
it('drops a late status after a session switch and removes the timer on exit', async () => {
  vi.useFakeTimers()
  const visit = new AbortController()
  let owner = 'PFirst'
  const read = vi.fn(async () => {
    owner = 'PSecond'
    return [{ id: 'test', completed: true }]
  })
  const events = createLocalEvents(read, () => owner, visit.signal)
  const action = vi.fn()
  events.on('action', action)
  events.track({ id: 'test' })
  await vi.advanceTimersByTimeAsync(20000)
  expect(action).not.toHaveBeenCalled()
  visit.abort()
  await vi.advanceTimersByTimeAsync(60000)
  expect(read).toHaveBeenCalledTimes(1)
})

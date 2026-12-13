import { MatrixEvent, type MatrixCall, type MatrixClient } from 'matrix-js-sdk'
import { afterEach, expect, it, vi } from 'vitest'
import { deviceStatus, pendingInvites, useEndDelivery } from './signalling'

const room = '!room:test.invalid'
const peer = '@person:test.invalid'
const call = { roomId: room, callId: 'one' } as MatrixCall
function event(type: string, id = 'one', lifetime = 60000) {
  return new MatrixEvent({
    type,
    room_id: room,
    sender: peer,
    origin_server_ts: Date.now(),
    content: { room_id: room, call_id: id, lifetime, status: 'busy' },
  })
}
function fake() {
  const events: MatrixEvent[] = []
  const replay = vi.fn()
  const client = {
    on: vi.fn(),
    off: vi.fn(),
    callEventHandler: {
      retryInvite: (e: MatrixEvent, ok: () => boolean) => {
        if (ok()) replay(e)
      },
    },
    getRoom: () => ({ getLiveTimeline: () => ({ getEvents: () => events }) }),
  } as unknown as MatrixClient
  return { client, events, replay }
}
afterEach(() => {
  vi.useRealTimers()
})
it('matches device status to the peer, room and current outbound call', () => {
  const status = event('org.bastyon.call.status')
  expect(deviceStatus(status, call, peer)).toBe('busy')
  expect(deviceStatus(status, call, 'other')).toBeUndefined()
  expect(deviceStatus(status, { ...call, roomId: 'other' } as MatrixCall, peer)).toBeUndefined()
  expect(deviceStatus(status, { ...call, callId: 'other' } as MatrixCall, peer)).toBeUndefined()
})
it('drops expired, cancelled, answered and previous session invites', async () => {
  vi.useFakeTimers()
  const { client, events, replay } = fake()
  const queue = pendingInvites(client)
  const invite = event('m.call.invite')
  for (const type of ['answer', 'reject', 'hangup']) {
    queue.keep(invite)
    events.push(event('m.call.' + type))
    queue.resume(invite, () => true)
    events.length = 0
  }
  queue.keep(invite)
  await vi.advanceTimersByTimeAsync(60000)
  queue.resume(invite, () => true)
  const fresh = event('m.call.invite', 'two')
  queue.keep(fresh)
  queue.dispose()
  queue.resume(fresh, () => true)
  expect(replay).not.toHaveBeenCalled()
})
it.each(['answer', 'expired', 'logout', 'retry'])(
  'stops stale decline retries - %s',
  async (mode) => {
    vi.useFakeTimers()
    const { client, events } = fake()
    const delivery = useEndDelivery()
    const unbind = delivery.bind(client)
    delivery.setDeadline(call, Date.now() + (mode === 'expired' ? 200 : 5000))
    const send = vi.fn().mockResolvedValue(undefined)
    client.onCallEndFailure!(call, Error('offline'), send)
    if (mode === 'answer') events.push(event('m.call.answer'))
    if (mode === 'logout') unbind()
    await vi.advanceTimersByTimeAsync(6000)
    expect(send).toHaveBeenCalledTimes(mode === 'retry' ? 1 : 0)
    expect(delivery.failed.value).toBe(mode === 'expired')
  }
)

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { MatrixClient } from 'matrix-js-sdk'
import { useCallDiagnostics } from './diagnostics'
import { createTurnPool } from './turn-pool'
import { watchMediaFlow, watchRecovery } from './recovery'

beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

function setup(policy: RTCIceTransportPolicy = 'all', outbound = true) {
  const data = useCallDiagnostics().begin()
  const dtls = Object.assign(new EventTarget(), { state: 'connected' })
  let config: RTCConfiguration = {
    iceTransportPolicy: policy,
    iceServers: [{ urls: 'turn:turn.test:3478' }],
  }
  const pc = Object.assign(new EventTarget(), {
    iceConnectionState: 'new',
    signalingState: 'stable',
    restartIce: vi.fn(),
    getTransceivers: () => [{ sender: { transport: dtls } }],
    getConfiguration: () => config,
    setConfiguration: (next: RTCConfiguration) => {
      config = next
    },
  })
  const client = {
    getTurnServers: () => [{ urls: ['turns:relay.test:443?transport=tcp'] }],
    getTurnServersExpiry: () => Date.now() + 60000,
  }
  const finish = vi.fn()
  const pool = createTurnPool()
  const recovery = watchRecovery(
    pc as unknown as RTCPeerConnection,
    client as unknown as MatrixClient,
    outbound,
    data,
    finish,
    pool
  )
  function state(value: string) {
    pc.iceConnectionState = value
    pc.dispatchEvent(new Event('iceconnectionstatechange'))
  }
  return { pc, dtls, finish, state, stop: recovery.stop, recovery, data, pool, client }
}

it('tries a confirmed relay once, uses rotated servers, and allows subsequent failover', () => {
  const { pc, state, stop, finish, data } = setup()
  pc.dispatchEvent(Object.assign(new Event('icecandidate'), { candidate: { type: 'relay' } }))
  state('checking')
  vi.advanceTimersByTime(5000)
  expect(pc.restartIce).toHaveBeenCalledOnce()
  expect(pc.getConfiguration()).toMatchObject({
    iceTransportPolicy: 'relay',
    iceServers: [{ urls: ['turns:relay.test:443?transport=tcp'] }],
  })
  state('connected')
  expect(pc.getConfiguration().iceTransportPolicy).toBe('all')
  state('disconnected')
  vi.advanceTimersByTime(5000)
  state('completed')
  vi.advanceTimersByTime(25000)
  expect(data.recovered).toBe(1)
  expect(finish).not.toHaveBeenCalled()
  stop()
})
it('never relaxes the explicit relay policy and bounds stalled negotiation', () => {
  const { pc, state, stop, finish, client } = setup('relay')
  client.getTurnServers = () => [{ urls: ['turn:turn.test:3478'] }]
  state('checking')
  vi.advanceTimersByTime(20000)
  expect(pc.restartIce).not.toHaveBeenCalled()
  expect(finish).toHaveBeenCalledWith('iceTimeout')
  expect(pc.getConfiguration().iceTransportPolicy).toBe('relay')
  stop()
})
it('keeps one deadline across disconnection, checking and failure', () => {
  const { pc, state, stop, finish } = setup('all', false)
  state('connected')
  state('disconnected')
  vi.advanceTimersByTime(11000)
  state('checking')
  state('failed')
  vi.advanceTimersByTime(1000)
  expect(finish).toHaveBeenCalledWith('iceTimeout')
  expect(pc.restartIce).not.toHaveBeenCalled()
  stop()
})
it('ends on final remote DTLS closure, detaches listeners and cancels timers', () => {
  const { dtls, state, finish, stop } = setup()
  state('connected')
  state('disconnected')
  dtls.state = 'closed'
  dtls.dispatchEvent(new Event('statechange'))
  expect(finish).toHaveBeenCalledWith('transportClosed')
  stop()
  dtls.dispatchEvent(new Event('statechange'))
  vi.advanceTimersByTime(60000)
  expect(finish).toHaveBeenCalledOnce()
})

it('retries a silent path only when ICE probes also go unanswered', () => {
  const restart = vi.fn()
  const sample = watchMediaFlow(restart)
  function tick(n: number, replies: number, packets = 0) {
    vi.advanceTimersByTime(1000)
    sample({
      sending: { packets: 40 },
      receiving: { requestsSent: n, responsesReceived: replies, packets },
    })
  }
  for (let n = 0; n < 10; n++) tick(n, n)
  expect(restart).not.toHaveBeenCalled()
  for (let n = 10; n < 25; n++) tick(n, 9)
  expect(restart).toHaveBeenCalledOnce()
  tick(25, 10, 1)
  for (let n = 26; n < 32; n++) tick(n, 10)
  expect(restart).toHaveBeenCalledTimes(2)
})

it('tries replacement servers on a stalled relay-only call without permitting direct ICE', () => {
  const { pc, state, stop } = setup('relay')
  state('checking')
  vi.advanceTimersByTime(11000)
  expect(pc.restartIce).toHaveBeenCalledOnce()
  expect(pc.getConfiguration()).toMatchObject({
    iceTransportPolicy: 'relay',
    iceServers: [{ urls: ['turns:relay.test:443?transport=tcp'] }],
  })
  stop()
})

it('coalesces network changes, retries when signalling is stable and cancels on hangup', () => {
  const { pc, state, stop, recovery } = setup('relay', false)
  state('connected')
  recovery.networkChanged()
  vi.advanceTimersByTime(200)
  recovery.networkChanged()
  pc.signalingState = 'have-local-offer'
  vi.advanceTimersByTime(700)
  expect(pc.restartIce).not.toHaveBeenCalled()
  pc.signalingState = 'stable'
  vi.advanceTimersByTime(500)
  expect(pc.restartIce).toHaveBeenCalledOnce()
  expect(pc.getConfiguration().iceTransportPolicy).toBe('relay')
  vi.advanceTimersByTime(3000)
  recovery.networkChanged()
  stop()
  vi.advanceTimersByTime(5000)
  expect(pc.restartIce).toHaveBeenCalledOnce()
})

it('does not blacklist an endpoint for credential errors or a failed second interface', () => {
  const { pc, pool, stop } = setup()
  const url = 'turn:turn.test:3478'
  const servers = [{ urls: [url, 'turn:backup.test:3478'] }]
  const error = (errorCode: number) =>
    pc.dispatchEvent(Object.assign(new Event('icecandidateerror'), { url, errorCode }))
  error(401)
  expect(pool.select(servers)).toEqual(servers)
  error(701)
  expect(pool.select(servers)[0]?.urls).not.toContain(url)
  pc.dispatchEvent(Object.assign(new Event('icecandidate'), { candidate: { type: 'relay', url } }))
  error(701)
  expect(pool.select(servers)).toEqual(servers)
  stop()
})

it('starts a deadline for candidate starvation only after both descriptions exist', () => {
  const { pc, finish, stop } = setup()
  Object.assign(pc, { localDescription: { type: 'offer' } })
  pc.dispatchEvent(new Event('signalingstatechange'))
  vi.advanceTimersByTime(35000)
  expect(finish).not.toHaveBeenCalled()
  Object.assign(pc, { remoteDescription: { type: 'answer' } })
  pc.dispatchEvent(new Event('signalingstatechange'))
  vi.advanceTimersByTime(20000)
  expect(finish).toHaveBeenCalledWith('iceTimeout')
  stop()
})

it('reacts to repeated unanswered checks earlier but not to isolated packet loss', () => {
  const restart = vi.fn()
  const update = watchMediaFlow(restart)
  const tick = (requestsSent: number, responsesReceived: number) => {
    vi.advanceTimersByTime(1050)
    update({ sending: { packets: 50 }, receiving: { packets: 0, requestsSent, responsesReceived } })
  }
  tick(1, 0)
  tick(2, 0)
  tick(3, 1)
  expect(restart).not.toHaveBeenCalled()
  tick(4, 1)
  tick(5, 1)
  tick(6, 1)
  expect(restart).toHaveBeenCalledOnce()
})

it('lets a starved answerer reach the next set of relays without racing the caller', () => {
  const { pc, state, stop } = setup('relay', false)
  state('checking')
  vi.advanceTimersByTime(5000)
  expect(pc.restartIce).not.toHaveBeenCalled()
  vi.advanceTimersByTime(2500)
  expect(pc.restartIce).toHaveBeenCalledOnce()
  expect(pc.getConfiguration().iceTransportPolicy).toBe('relay')
  state('connected')
  vi.advanceTimersByTime(15000)
  expect(pc.restartIce).toHaveBeenCalledOnce()
  stop()
})

it.each(['stalled', 'connected', 'ended'])(
  'handles TURN renewal when the call is %s',
  async (phase) => {
    const { pc, state, client, stop } = setup('relay')
    let renewed = false
    client.getTurnServersExpiry = () => (renewed ? Date.now() + 60000 : 0)
    Object.assign(client, {
      checkTurnServers: async () => {
        renewed = true
        return true
      },
    })
    state('checking')
    vi.advanceTimersByTime(5000)
    if (phase === 'ended') stop()
    if (phase === 'connected') state('completed')
    await vi.advanceTimersByTimeAsync(1)
    expect(pc.restartIce).toHaveBeenCalledTimes(phase === 'stalled' ? 1 : 0)
    stop()
  }
)

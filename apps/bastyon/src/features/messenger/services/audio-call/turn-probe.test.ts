import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { MatrixClient } from 'matrix-js-sdk'
import { useTorStore } from '@/stores/tor-store'
import { probeTurn } from './turn-probe'
import { useCallDiagnostics } from './diagnostics'

const pcs: Probe[] = []
class Probe {
  onicecandidate?: (e: { candidate: { type: string } | null }) => void
  constructor(public config: RTCConfiguration) {
    pcs.push(this)
  }
  close = vi.fn()
  addTransceiver = vi.fn()
  createOffer = async () => ({})
  setLocalDescription = vi.fn()
}
const servers = [
  {
    urls: [
      'turn:private.test:3478',
      'turn:private.test:3478?transport=tcp',
      'turn:private.test:443?transport=tcp',
      'turns:private.test:443?transport=tcp',
      'stun:private.test',
    ],
    username: 'private-user',
    credential: 'private-password',
  },
]
const client = {
  getTurnServersExpiry: () => Date.now() + 50000,
  getTurnServers: () => servers,
} as unknown as MatrixClient
beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
  vi.stubGlobal('RTCPeerConnection', Probe)
  pcs.length = 0
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it('checks each advertised transport separately and reports only fixed categories', async () => {
  const signal = new AbortController().signal
  const result = probeTurn(client, signal, signal)
  expect(pcs).toHaveLength(4)
  for (const pc of pcs) {
    expect(pc.config.iceTransportPolicy).toBe('relay')
    expect(pc.config.iceServers![0]!.urls).toHaveLength(1)
  }
  pcs[0]!.onicecandidate!({ candidate: { type: 'relay' } })
  pcs[1]!.onicecandidate!({ candidate: null })
  pcs[2]!.onicecandidate!({ candidate: { type: 'relay' } })
  await vi.advanceTimersByTimeAsync(4500)
  expect(await result).toMatchObject({
    udp: { result: 'allocated' },
    tcp: { result: 'noRelay' },
    tcp443: { result: 'allocated' },
    tls: { result: 'notOffered' },
    tls443: { result: 'timeout' },
  })
  expect(JSON.stringify(await result)).not.toContain('private')
  for (const pc of pcs) expect(pc.close).toHaveBeenCalledOnce()
})
it('closes every probe on Tor selection and refuses to gather again', async () => {
  const signal = new AbortController().signal
  const result = probeTurn(client, signal, signal)
  useTorStore().routePending = true
  for (const pc of pcs) expect(pc.close).toHaveBeenCalledOnce()
  expect(await result).toEqual({ result: 'cancelled' })
  expect(await probeTurn(client, signal, signal)).toEqual({ result: 'blockedByPolicy' })
  expect(pcs).toHaveLength(4)
})
it('discards all call diagnostics at logout', () => {
  const store = useCallDiagnostics()
  const clear = store.bind(client)
  const data = store.begin()
  data.result = 'private-user'
  data.metrics.sample(
    {
      sending: { kind: 'turn', local: 'relay', remote: null },
      receiving: { kind: 'unknown', local: null, remote: null },
    },
    {
      sending: { source: 'private-device', relayProtocol: 'private' },
      receiving: { lost: 2, packets: 98, rttMs: 112, jitterMs: 33 },
    }
  )
  expect(store.report()).toMatchObject({
    result: 'unknown',
    peakRttMs: '<=150',
    peakJitterMs: '<=60',
    lossPercent: '<=3',
  })
  expect(JSON.stringify(store.report())).not.toContain('private')
  clear()
  expect(store.report()).toBeUndefined()
})

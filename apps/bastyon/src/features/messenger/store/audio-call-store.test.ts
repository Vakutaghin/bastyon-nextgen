import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { CallEvent, type MatrixClient } from 'matrix-js-sdk'
import { CallErrorCode, CallState } from 'matrix-js-sdk/lib/webrtc/call'
import { EventEmitter } from 'events'
import { useAudioCallStore } from './audio-call-store'

import { useTorStore } from '@/stores/tor-store'
vi.mock('@/stores/user-relations-store', () => ({
  useUserRelationsStore: () => ({ blocksLoaded: true }),
}))
vi.mock('../services/audio-call/policy', () => ({
  audioCallPeer: () => ({ id: '@peer:test', name: 'Pilot', mine: true, theirs: true }),
}))

function setup() {
  const calls = useAudioCallStore()
  const pc = Object.assign(new EventTarget(), {
    iceConnectionState: 'connected',
    getStats: async () => new Map(),
    getConfiguration: () => ({ iceTransportPolicy: 'relay' }),
  })
  const roomId = '!room:test'
  const call = Object.assign(new EventEmitter(), {
    roomId,
    callId: 'demo',
    state: CallState.Connected,
    callHasEnded: () => false,
    placeVoiceCall: vi.fn(async () => {
      call.emit(CallEvent.PeerConnectionCreated, pc)
      call.emit(CallEvent.State)
    }),
    hangup(reason: CallErrorCode) {
      Object.assign(call, { state: CallState.Ended, hangupReason: reason })
      call.emit(CallEvent.State)
    },
  })
  const client = Object.assign(new EventEmitter(), {
    getDeviceId: () => 'test',
    supportsVoip: () => true,
    isInitialSyncComplete: () => true,
    getRoom: () => null,
    getUserId: () => '@me:test',
    createCall: () => call,
    getMediaHandler: () => ({ stopAllStreams: vi.fn() }),
  })
  const stop = calls.bind(client as unknown as MatrixClient)
  return { calls, call, roomId, pc, stop }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
  vi.stubGlobal('RTCPeerConnection', class {})
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn() } })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it('tracks one call, clears stale ICE data on disconnect and keeps the duration after recovery', async () => {
  const { calls, call, roomId, pc, stop } = setup()
  try {
    await calls.dial(roomId)
    await calls.dial(roomId)
    expect(call.placeVoiceCall).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls.routes?.sending.kind).toBe('turn')
    pc.iceConnectionState = 'disconnected'
    pc.dispatchEvent(new Event('iceconnectionstatechange'))
    expect(calls.phase).toBe('recovering')
    expect(calls.routes).toBeNull()
    pc.iceConnectionState = 'connected'
    pc.dispatchEvent(new Event('iceconnectionstatechange'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(calls.transitions).toHaveLength(1)
    expect(calls.phase).toBe('connected')
    calls.end()
    expect(calls.history(roomId)[0]).toMatchObject({ seconds: 3, result: 'ended' })
    expect(calls.transitions).toHaveLength(0)
    expect(calls.metrics).toBeNull()
  } finally {
    stop()
  }
  expect(calls.history(roomId)).toHaveLength(0)
})

it('ends a running call on route selection and refuses another before Ready', async () => {
  const { calls, call, roomId, stop } = setup()
  try {
    await calls.dial(roomId)
    const tor = useTorStore()
    tor.routePending = true
    expect(call.state).toBe(CallState.Ended)
    tor.enabled = true
    tor.routePending = false
    await calls.dial(roomId)
    expect(call.placeVoiceCall).toHaveBeenCalledOnce()
  } finally {
    stop()
  }
})

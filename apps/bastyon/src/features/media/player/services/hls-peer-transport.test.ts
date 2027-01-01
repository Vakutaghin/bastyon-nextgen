import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Hls from 'hls.js'
import { EventEmitter } from 'events'
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import { useTorStore } from '@/stores/tor-store'
import { attachPeerTransport } from './hls-peer-transport'
import { createVideoTraffic } from './video-traffic'

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), created: vi.fn(), destroy: vi.fn() }))
vi.mock('@/helpers/api/request', () => ({ appFetch: mocks.fetch }))
vi.mock('./peer-exchange', () => ({
  PeerExchange: class {
    constructor(_source: unknown, _hashes: unknown, _traffic: unknown, receiveOnly: boolean) {
      mocks.created(receiveOnly)
    }
    destroy = mocks.destroy
  },
}))

const source = {
  playlistUrl: 'https://video.example/master.m3u8',
  hashesUrl: 'https://video.example/hashes',
  trackers: ['wss://video.example/tracker'],
}
let events: EventEmitter
const mount = () => {
  events = new EventEmitter()
  const hls = Object.assign(events, { config: { loader: class {} } }) as unknown as Hls
  return attachPeerTransport(hls, source, createVideoTraffic(), document.createElement('video'))
}
beforeEach(() => {
  setActivePinia(createPinia())
  vi.stubGlobal('RTCPeerConnection', class {})
  vi.clearAllMocks()
  mocks.fetch.mockImplementation(async () => new Response('{}'))
})
afterEach(() => {
  events?.emit(Hls.Events.DESTROYING)
  vi.unstubAllGlobals()
})

describe('peer sharing policy for an active HLS player', () => {
  it.each([undefined, 'unknown', 'cellular'])('requires opt-in to upload on %s', async (type) => {
    vi.stubGlobal('navigator', { connection: type && Object.assign(new EventTarget(), { type }) })
    mount()
    await vi.waitFor(() => expect(mocks.created).toHaveBeenLastCalledWith(true))
    const prefs = useAppPreferencesStore()
    prefs.allowMobileVideoUpload = true
    expect(mocks.destroy).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(mocks.created).toHaveBeenLastCalledWith(false))
    prefs.allowMobileVideoUpload = false
    expect(mocks.destroy).toHaveBeenCalledTimes(2)
    await vi.waitFor(() => expect(mocks.created).toHaveBeenLastCalledWith(true))
  })
  it('stops uploading on leaving Wi-Fi and resumes on Ethernet', async () => {
    const connection = Object.assign(new EventTarget(), { type: 'wifi' })
    vi.stubGlobal('navigator', { connection })
    mount()
    await vi.waitFor(() => expect(mocks.created).toHaveBeenLastCalledWith(false))
    connection.type = 'cellular'
    connection.dispatchEvent(new Event('change'))
    expect(mocks.destroy).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(mocks.created).toHaveBeenLastCalledWith(true))
    connection.type = 'ethernet'
    connection.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(mocks.created).toHaveBeenLastCalledWith(false))
  })
  it('never starts peer discovery when Tor is enabled', () => {
    const tor = useTorStore()
    tor.enabled = true
    mount()
    expect(mocks.fetch).not.toHaveBeenCalled()
    expect(mocks.created).not.toHaveBeenCalled()
  })
  it('starts automatically and disconnects immediately on Tor or suspension', async () => {
    const tor = useTorStore()
    const suspend = mount()
    await vi.waitFor(() => expect(mocks.created).toHaveBeenCalledTimes(1))
    tor.enabled = true
    expect(mocks.destroy).toHaveBeenCalledTimes(1)
    tor.enabled = false
    await vi.waitFor(() => expect(mocks.created).toHaveBeenCalledTimes(2))
    suspend!(true)
    expect(mocks.destroy).toHaveBeenCalledTimes(2)
  })
  it('ignores a hash response that arrives after the player closed', async () => {
    let resolve!: (r: Response) => void
    mocks.fetch.mockReturnValue(
      new Promise<Response>((done) => {
        resolve = done
      })
    )
    mount()
    events.emit(Hls.Events.DESTROYING)
    expect(mocks.fetch.mock.calls[0]![1].signal.aborted).toBe(true)
    resolve(new Response('{}'))
    await new Promise((done) => setTimeout(done, 0))
    expect(mocks.created).not.toHaveBeenCalled()
  })
})

it('VP-13: временная 503 для таблицы хешей не выключает P2P на весь просмотр', async () => {
  vi.useFakeTimers()
  try {
    mocks.fetch.mockResolvedValueOnce(new Response('busy', { status: 503 }))
    mount()
    await vi.advanceTimersByTimeAsync(60000)
    expect(mocks.fetch).toHaveBeenCalledTimes(2)
    await vi.waitFor(() => expect(mocks.created).toHaveBeenCalledOnce())
  } finally {
    vi.useRealTimers()
  }
})
it.each(['tor', 'close', 'pause'])('VP-13: отмена запроса хешей при %s', async (action) => {
  vi.useFakeTimers()
  try {
    mocks.fetch.mockResolvedValueOnce(new Response('busy', { status: 503 }))
    const suspend = mount()
    await vi.advanceTimersByTimeAsync(500)
    if (action === 'tor') useTorStore().enabled = true
    else if (action === 'close') events.emit(Hls.Events.DESTROYING)
    else suspend!(true)
    await vi.advanceTimersByTimeAsync(60000)
    expect(mocks.fetch).toHaveBeenCalledOnce()
    expect(mocks.created).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})
it.each([
  [404, 1],
  [503, 3],
])('VP-13: ограничение повторов для HTTP %i', async (status, attempts) => {
  vi.useFakeTimers()
  try {
    mocks.fetch.mockImplementation(async () => new Response('error', { status }))
    mount()
    await vi.advanceTimersByTimeAsync(60000)
    expect(mocks.fetch).toHaveBeenCalledTimes(attempts)
  } finally {
    vi.useRealTimers()
  }
})

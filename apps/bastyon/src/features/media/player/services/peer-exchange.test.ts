import { afterEach, describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'events'
import type { Segment } from 'p2p-media-loader-core-basyton/dist/loader-interface'
import { PeerExchange, expectedHash } from './peer-exchange'
import { createVideoTraffic, currentSource } from './video-traffic'

const mocks = vi.hoisted(() => ({ download: vi.fn(), swarm: vi.fn(), abort: vi.fn() }))
const wire = new EventEmitter()
vi.mock('p2p-media-loader-core-basyton/dist/p2p-media-manager', () => ({
  P2PMediaManager: class {
    on = wire.on.bind(wire)
    removeAllListeners = wire.removeAllListeners.bind(wire)
    setStreamSwarmId = mocks.swarm
    download = mocks.download
    abort = mocks.abort
    destroy = vi.fn()
    getPeers = () => new Map()
  },
}))

const master = 'https://video.example/master.m3u8'
const file = 'https://video.example/file.mp4'
const hash = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' // abc
const table = { 'file.mp4': { '12-14': hash } }
let exchange: PeerExchange | undefined
afterEach(() => {
  exchange?.destroy()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('PeerTube peer transport', () => {
  function prepare(): Segment {
    exchange = new PeerExchange(
      { playlistUrl: master, hashesUrl: 'https://video.example/hashes', trackers: [] },
      table,
      createVideoTraffic(),
      false
    )
    return exchange.segment('V2', 17, file, '12-14')!
  }
  it('joins the original variant swarm and requests the original media sequence', () => {
    expect(prepare().id).toBe(master + '+V2+17')
    expect(mocks.swarm).toHaveBeenCalledWith(master + '+V2', master)
    expect(exchange!.segment('V2', 18, file, '15-18')).toBeUndefined()
    expect(expectedHash(table, file)).toBeUndefined()
    expect(expectedHash({ 'file.mp4': hash }, file)).toBe(hash)
  })
  it.each([
    ['abc', true],
    ['abd', false],
  ])('validates the received range %s', async (content, valid) => {
    const segment = prepare()
    mocks.download.mockReturnValue(true)
    const result = exchange!.receive(segment, new AbortController().signal)
    const bytes = new TextEncoder().encode(String(content)).buffer
    wire.emit('segment-loaded', segment, bytes)
    expect(await result).toBe(valid ? bytes : undefined)
  })
  it('falls back immediately when no peer offers the segment', async () => {
    const segment = prepare()
    mocks.download.mockReturnValue(false)
    expect(await exchange!.receive(segment, new AbortController().signal)).toBeUndefined()
    expect(mocks.abort).not.toHaveBeenCalled()
  })
  it.each(['silent peer', 'stalled verification'])('bounds the wait for %s', async (failure) => {
    vi.useFakeTimers()
    const segment = prepare()
    mocks.download.mockReturnValue(true)
    mocks.abort.mockImplementationOnce(() => {
      throw new Error('Data channel closed')
    })
    const pending = exchange!.receive(segment, new AbortController().signal)
    if (failure === 'stalled verification') {
      vi.spyOn(crypto.subtle, 'digest').mockReturnValueOnce(new Promise(() => {}))
      wire.emit('segment-loaded', segment, new ArrayBuffer(3))
    }
    await vi.advanceTimersByTimeAsync(2000)
    expect(await pending).toBeUndefined()
    expect(mocks.abort).toHaveBeenCalledWith(segment)
  })
  it('releases a pending request on shutdown so HTTP can continue', async () => {
    const segment = prepare()
    mocks.download.mockReturnValue(true)
    const pending = exchange!.receive(segment, new AbortController().signal)
    exchange!.destroy()
    exchange = undefined
    expect(await pending).toBeUndefined()
    expect(mocks.abort).toHaveBeenCalledWith(segment)
  })
  it('uses recent media traffic independently of peer count', () => {
    const traffic = createVideoTraffic()
    Object.assign(traffic, { mode: 'hls', peers: 2, lastPeer: 1000, lastServer: 3000 })
    expect(currentSource(traffic, 4000)).toBe('mixed')
    expect(currentSource(traffic, 6000)).toBe('server')
    expect(currentSource(traffic, 8000)).toBe('idle')
  })
})

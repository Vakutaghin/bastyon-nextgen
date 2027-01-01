import { setPreferredQuality } from '@/services/media/video-quality'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { clearPeerTubeInfoCache, getPeerTubeVideoInfo as info } from '@/helpers/api/peertube-api'
import { getVideoSourcesFromUrl, peerVideoSource } from '@/helpers/api/peertube-url'
const fetch = vi.hoisted(() => vi.fn())
vi.mock('@/helpers/api/request', () => ({ appFetch: fetch }))
vi.mock('@/helpers/api/node-selector', () => ({
  orderedProxies: async () => [{ host: 'proxy.example', port: 443 }],
}))
vi.mock('@/services/offline-video/offline-lookup', () => ({ offlineSources: async () => null }))
const good = { uuid: 'abc', files: [{ fileUrl: 'https://cdn.example/v.mp4' }] }
const reply = (body: unknown) => new Response(JSON.stringify(body))
beforeEach(() => {
  vi.useFakeTimers()
  clearPeerTubeInfoCache()
  fetch.mockReset()
})
afterEach(() => vi.useRealTimers())

it('VP-01: получены заголовки, тело JSON зависло, повтор может получить живой ответ', async () => {
  let resume!: () => void
  const pending = new Promise<void>((ok) => {
    resume = ok
  })
  fetch
    .mockImplementationOnce(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        await pending
        return good
      },
    }))
    .mockImplementation(async () => reply(good))
  const first = info('video.example', 'abc').catch(() => null)
  await vi.advanceTimersByTimeAsync(31000)
  const retry = info('video.example', 'abc').catch(() => null)
  await vi.advanceTimersByTimeAsync(11000)
  const calls = fetch.mock.calls.length
  resume()
  const [, result] = await Promise.all([first, retry])
  expect(result?.uuid).toBe('abc')
  expect(calls).toBeGreaterThan(1)
})
it('VP-02: ответ 200 с ошибкой не останавливает поиск в архиве и на исходной ноде', async () => {
  fetch.mockImplementation(async (url: string) =>
    reply(url.includes('archive.') ? { status: 503, error: 'busy' } : good)
  )
  const result = info('peertube3501.pocketnet.app', 'abc')
  await vi.advanceTimersByTimeAsync(5000)
  expect((await result).uuid).toBe('abc')
})
it('VP-03: второй доступный HLS после пустой записи', async () => {
  const master = 'https://cdn.example/master.m3u8'
  fetch.mockImplementation(async () =>
    reply({ uuid: 'abc', streamingPlaylists: [{}, { playlistUrl: master }] })
  )
  const sources = await getVideoSourcesFromUrl('peertube://video.example/abc')
  expect(sources.hlsPlaylistUrl).toBe(master)
})
it('VP-04: неверный адрес трекера не считается рабочей конфигурацией', () => {
  const source = peerVideoSource({
    privacy: { id: 1 },
    isLive: false,
    trackerUrls: ['wss://'],
    streamingPlaylists: [
      { playlistUrl: 'https://v.example/master.m3u8', segmentsSha256Url: 'hash.json' },
    ],
  } as never)
  expect(source).toBeUndefined()
})
it('VP-10: выбор резервного файла учитывает новое качество без второго запроса', async () => {
  const files = [240, 720].map((id) => ({
    resolution: { id },
    fileUrl: 'https://cdn.example/' + id + '.mp4',
  }))
  fetch.mockImplementation(async () => reply({ uuid: 'abc', files }))
  setPreferredQuality(null)
  try {
    const sources = await getVideoSourcesFromUrl('peertube://video.example/abc')
    expect(sources.progressiveUrl).toContain('720.mp4')
    setPreferredQuality(240)
    expect(sources.progressiveUrl).toContain('240.mp4')
    expect(fetch).toHaveBeenCalledOnce()
  } finally {
    setPreferredQuality(null)
  }
})

it('VP-01: зависшее чтение HLS у заготовки архива не мешает запросу к ноде', async () => {
  const playlistUrl = 'https://cdn.example/archive.m3u8'
  fetch
    .mockResolvedValueOnce(
      reply({ uuid: 'abc', videoBrief: true, status: 404, streamingPlaylists: [{ playlistUrl }] })
    )
    .mockResolvedValueOnce({ ok: true, text: () => new Promise(() => {}) })
    .mockImplementation(async () => reply(good))
  const result = info('peertube3501.pocketnet.app', 'abc')
  await vi.advanceTimersByTimeAsync(11000)
  expect((await result).servedBy).toBe('peertube3501.pocketnet.app')
  expect(fetch.mock.calls[1]![0]).toBe(playlistUrl)
  expect(fetch.mock.calls[1]![1].signal.aborted).toBe(true)
})
it('VP-03, VP-04: плейлист и хеши одного варианта, только уникальные адреса WSS', () => {
  const source = peerVideoSource({
    privacy: { id: 1 },
    isLive: false,
    trackerUrls: [
      'wss://',
      'ws://example.org',
      'wss://tracker.example:443/t',
      'wss://tracker.example/t',
    ],
    streamingPlaylists: [
      { playlistUrl: 'broken', segmentsSha256Url: 'bad.json' },
      { playlistUrl: 'https://cdn.example/ok.m3u8', segmentsSha256Url: 'ok.json' },
    ],
  } as never)
  expect(source).toEqual({
    playlistUrl: 'https://cdn.example/ok.m3u8',
    hashesUrl: 'https://cdn.example/ok.json',
    trackers: ['wss://tracker.example/t'],
  })
})

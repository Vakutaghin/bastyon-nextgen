import { afterEach, expect, it, vi } from 'vitest'
import type { LoaderCallbacks, LoaderConfiguration, LoaderContext } from 'hls.js'
import { embedded } from '../../runtime/context'
import { MarketVideoLoader } from './video-loader'

const folder = 'https://peertube9999.pocketnet.app/static/streaming-playlists/hls/demo/'
function load(loader: MarketVideoLoader, ctx: LoaderContext) {
  const cb: LoaderCallbacks<LoaderContext> = {
    onError: vi.fn(),
    onTimeout: vi.fn(),
    onSuccess: vi.fn(),
  }
  loader.load(ctx, {} as LoaderConfiguration, cb)
  return cb
}
afterEach(() => {
  delete embedded.fetch
})

it('uses the current visit for HLS and blocks an outside fragment', async () => {
  const read = vi.fn(async () => new Response('#EXTM3U'))
  embedded.fetch = read
  const list = load(new MarketVideoLoader(), { url: folder + 'master.m3u8', responseType: 'text' })
  await vi.waitFor(() =>
    expect(list.onSuccess).toHaveBeenCalledWith(
      expect.objectContaining({ data: '#EXTM3U' }),
      expect.anything(),
      expect.anything(),
      expect.anything()
    )
  )
  const other = load(new MarketVideoLoader(), {
    url: 'https://other.invalid/segment.ts',
    responseType: 'arraybuffer',
  })
  await vi.waitFor(() => expect(other.onError).toHaveBeenCalledOnce())
  expect(read).toHaveBeenCalledOnce()
})
it('cancels the requested byte range when the viewer closes', async () => {
  const read = vi.fn(
    async (_url: RequestInfo | URL, _init?: RequestInit) => new Response('abc', { status: 206 })
  )
  embedded.fetch = read
  const loader = new MarketVideoLoader()
  const part = load(loader, {
    url: folder + 'video.mp4',
    responseType: 'arraybuffer',
    rangeStart: 3,
    rangeEnd: 6,
  })
  loader.destroy()
  await new Promise((r) => setTimeout(r, 0))
  const init = read.mock.calls[0]![1]!
  expect(new Headers(init.headers).get('Range')).toBe('bytes=3-5')
  expect(init.signal?.aborted).toBe(true)
  expect(part.onSuccess).not.toHaveBeenCalled()
  expect(part.onError).not.toHaveBeenCalled()
})

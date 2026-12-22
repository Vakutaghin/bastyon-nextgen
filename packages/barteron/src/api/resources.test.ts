import { expect, it, vi } from 'vitest'
import { createResourceFetch, readVideo, videoResource, NOTIFICATIONS } from './resources'
const id = '12345678-1234-1234-1234-123456789012'
const host = 'peertube9999.pocketnet.app'
const base = 'https://' + host + '/static/streaming-playlists/hls/' + id + '/'
it('reads standalone metadata only for a known host and the requested video', async () => {
  const fetcher = vi.fn(async () =>
    Response.json({ uuid: id, thumbnailPath: '/static/thumbnails/demo.jpg' })
  )
  expect(await readVideo('peertube://other.invalid/' + id, fetcher)).toBeNull()
  expect(fetcher).not.toHaveBeenCalled()
  expect(await readVideo('peertube://' + host + '/' + id, fetcher)).toMatchObject({
    data: { original: { uuid: id }, thumbnail: 'https://' + host + '/static/thumbnails/demo.jpg' },
  })
  await expect(
    readVideo('peertube://' + host + '/' + id, async () => Response.json({ uuid: 'other' }))
  ).rejects.toThrow('invalid_video')
})
it('checks playlists and segments and forwards a byte range without other headers', async () => {
  const fetcher = vi.fn(
    async (_url: string | URL | Request, _init?: RequestInit) => new Response('a', { status: 206 })
  )
  const send = createResourceFetch(fetcher, new AbortController().signal)
  expect(videoResource(new URL(base + 'master.m3u8'))).toBe(true)
  await send(base + 'video-360-fragmented.mp4', {
    headers: { Range: 'bytes=10-23', Authorization: 'ignored' },
  })
  expect(fetcher.mock.calls[0]![1]?.headers).toEqual({ Range: 'bytes=10-23' })
  for (const url of [
    base + 'segment.mp4?x=1',
    base + 'file.html',
    base.replace(host, 'other.invalid') + 'file.ts',
    base.replace('https:', 'http:') + 'index.m3u8',
  ])
    await expect(send(url)).rejects.toThrow('read_only')
  expect(fetcher).toHaveBeenCalledOnce()
})
it('binds subscription writes and survey answers to the current visit and address', async () => {
  let me: string | null = 'DemoA'
  const ctrl = new AbortController()
  const fetcher = vi.fn(async () => Response.json({ result: 'success' }))
  const send = createResourceFetch(fetcher, ctrl.signal, () => me)
  const bot = NOTIFICATIONS + '/vk-notifications/subscriptions/get'
  const request = { method: 'POST', body: JSON.stringify({ address: me }) }
  await expect(send(bot, request)).rejects.toThrow('read_only')
  const signed = { ...request, headers: { Signature: JSON.stringify({ address: me }) } }
  await send(bot, signed)
  await send(NOTIFICATIONS + '/survey/check', request)
  await expect(send(bot + '/extra', signed)).rejects.toThrow('read_only')
  me = 'DemoB'
  await expect(send(bot, signed)).rejects.toThrow('read_only')
  await expect(send(bot, { ...signed, body: JSON.stringify({ address: me }) })).rejects.toThrow(
    'read_only'
  )
  me = null
  await expect(send(NOTIFICATIONS + '/survey/form', request)).rejects.toThrow('read_only')
  expect(fetcher).toHaveBeenCalledTimes(2)
})

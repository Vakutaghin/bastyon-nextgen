import { expect, it, vi } from 'vitest'
import { sendAttachment, readAttachment, mediaPath } from '@nextgen/messenger/inbox-media'
it.each([
  ['video/webm', [26, 69, 223, 163]],
  ['image/jpeg', [255, 216, 255, 225]],
  ['image/webp', [82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80]],
] as const)('sends and reads encrypted %s', async (type, bytes) => {
  const file = new File([new Uint8Array(bytes)], 'test', { type })
  let key = ''
  const service = {
    async encryptKey(value: string) {
      key = value
      return { keys: 'wrapped', block: 10, v: 2 }
    },
    async decryptEvent() {
      return key
    },
  }
  let body!: Blob
  const client = {
    uploadContent: vi.fn(async (encrypted: Blob) => {
      body = encrypted
      return { content_uri: 'mxc://test/id' }
    }),
    makeTxnId: () => 'txn',
    sendEvent: vi.fn(
      async (_room: string, _type: string, _content: Parameters<typeof readAttachment>[1]) => ({
        event_id: '$message',
      })
    ),
  }
  const users = [{ id: '@test:host' }] as never
  const ready = vi.fn()
  await sendAttachment(client as never, '!room:test', file, users, service as never, ready)
  expect(ready).toHaveBeenCalledTimes(2)
  expect(body.type).toBe('application/octet-stream')
  expect(body.size).toBeGreaterThan(file.size)
  const event = client.sendEvent.mock.calls[0]![2]
  expect(event.info?.secrets).toMatchObject({ keys: 'wrapped' })
  const transport = vi.fn(async () => new Response(await body.arrayBuffer()))
  vi.stubGlobal('fetch', transport)
  const blob = await readAttachment(
    'https://matrix.test',
    event,
    '@test:host',
    users,
    service as never,
    new AbortController().signal
  )
  expect(transport).toHaveBeenCalledWith(
    'https://matrix.test/_matrix/media/v3/download/test/id',
    expect.anything()
  )
  expect(blob.type).toBe(type)
  expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array(bytes))
})
it('rejects off-site media and malformed paths', () => {
  expect(() => mediaPath({ url: 'https://elsewhere.test/track' })).toThrow()
  expect(() => mediaPath({ url: 'mxc://../test' })).toThrow()
})

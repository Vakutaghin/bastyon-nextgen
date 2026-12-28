import type { MatrixClient } from 'matrix-js-sdk'
import type { DirectTransport } from './direct'
import type { PcryptoService, User, DecryptableEvent } from './pcrypto'
import { encryptBlobWithRandomKey, wrapKeyForRoom } from './media-encrypt'
import { decryptBytesWithSecret, sniffMimeFromBytes } from './media-decrypt'

const maxBytes = 25 * 1024 * 1024
type MediaKind = 'image' | 'video'
type Attachment = {
  msgtype?: string
  url?: string
  info?: { url?: string; httpUrl?: string; mimetype?: string; size?: number } & NonNullable<
    DecryptableEvent['content']
  >['info']
}

export function mediaKind(content: Attachment): MediaKind | undefined {
  if (content.msgtype === 'm.image') return 'image'
  if (content.msgtype === 'm.video') return 'video'
  return undefined
}

// A sender may name a media ID, never the server from which the client fetches it.
export function mediaPath(content: Attachment) {
  for (const raw of [content.info?.url, content.url, content.info?.httpUrl]) {
    if (typeof raw !== 'string') continue
    const match =
      /^(?:mxc:\/\/|https?:\/\/[^/]+\/_matrix\/(?:media\/(?:v3|r0|v1)|client\/v1\/media)\/download\/)([a-zA-Z0-9.:-]+)\/([\w-]+)(?:[/?#]|$)/.exec(
        raw
      )
    if (match && match[1] !== '.' && match[1] !== '..')
      return '/_matrix/media/v3/download/' + match[1] + '/' + match[2]
  }
  throw new Error('chat_media_missing')
}

export async function sendAttachment(
  c: MatrixClient,
  id: string,
  file: File,
  users: User[],
  service: PcryptoService,
  ready: () => void
) {
  const kind = file.type.startsWith('image/')
    ? 'image'
    : file.type.startsWith('video/')
      ? 'video'
      : null
  if (!kind || !file.size || file.size > maxBytes) throw new Error('chat_media_invalid')
  const { encryptedBlob, secretStr } = await encryptBlobWithRandomKey(file)
  const secrets = await wrapKeyForRoom(service, secretStr, users, 10)
  ready()
  const { content_uri: url } = await c.uploadContent(encryptedBlob, {
    type: 'application/octet-stream',
    name: kind,
  })
  if (!url?.startsWith('mxc://')) throw new Error('chat_media_missing')
  ready()
  const result = await (c as unknown as DirectTransport).sendEvent(
    id,
    'm.room.message',
    {
      msgtype: 'm.' + kind,
      body: kind,
      url,
      info: { url, mimetype: file.type, size: encryptedBlob.size, secrets },
      block: secrets.block,
      version: secrets.v,
    },
    c.makeTxnId()
  )
  if (!result?.event_id) throw new Error('chat_no_receipt')
  return result
}

async function download(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, redirect: 'error', credentials: 'omit' })
  if (response.status >= 500 || response.status === 408)
    throw new TypeError('chat_media_unavailable')
  if (
    !response.ok ||
    Number(response.headers.get('content-length')) > maxBytes + 16 ||
    !response.body
  )
    throw new Error('chat_media_missing')
  const reader = response.body.getReader()
  const parts: BlobPart[] = []
  let bytes = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.length
    if (bytes > maxBytes + 16) {
      await reader.cancel()
      throw new Error('chat_media_invalid')
    }
    parts.push(value as BlobPart)
  }
  return new Blob(parts).arrayBuffer()
}

export async function readAttachment(
  base: string,
  content: Attachment,
  sender: string,
  users: User[],
  service: PcryptoService,
  signal: AbortSignal
) {
  const kind = mediaKind(content)
  if (!kind || !users.some((u) => u.id === sender)) throw new Error('chat_media_invalid')
  const info = content.info
  const url = base + mediaPath(content)
  const secret = info?.secrets
    ? await service.decryptEvent({ sender, content: { info } }, users)
    : null
  if (info?.secrets && !secret) throw new Error('chat_media_locked')
  async function receive() {
    for (let attempt = 0; ; attempt++) {
      if (signal.aborted) throw new Error('chat_media_cancelled')
      try {
        return await download(url, signal)
      } catch (error) {
        if (signal.aborted || kind !== 'image' || attempt >= 2 || !(error instanceof TypeError))
          throw error
        await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)))
      }
    }
  }
  const raw = await receive()
  const data = secret ? await decryptBytesWithSecret(raw, secret.trim()) : new Uint8Array(raw)
  const type = sniffMimeFromBytes(data)
  if (!type?.startsWith(kind + '/')) throw new Error('chat_media_invalid')
  return new Blob([data as BlobPart], { type })
}

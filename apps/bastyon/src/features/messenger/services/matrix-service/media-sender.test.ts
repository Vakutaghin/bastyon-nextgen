// Медиа в чате: загрузка в media-store (строка или {content_uri} от SDK,
// прогресс), события m.audio/m.image/m.video/m.file с http-адресом и
// секретами шифрования, длительность в мс, миниатюра видео. m.file кладёт
// в body JSON {name, type, size, url}: так его читают bastyon-chat и
// forta.chat (иначе у них «NaN undefined»). Донат — m.text с
// pocketnet_transaction и читаемым body для сторонних клиентов.

import { changeTorRoute } from '@/helpers/tor/route-lifetime'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./mxc-resolver', () => ({
  resolveMxcHttpUrl: (_client: unknown, mxc: string) =>
    mxc.startsWith('mxc://') ? `https://media.example/${mxc.slice(6)}` : '',
}))

const { routing, matrixFetch } = vi.hoisted(() => ({
  routing: { mode: 'direct' as string },
  matrixFetch: vi.fn(),
}))
vi.mock('@/helpers/tor/tor-gate', () => ({ torRoutingMode: async () => routing.mode }))
vi.mock('@/helpers/api/fetch-strategies', () => ({ matrixFetch }))

import {
  sendAudio,
  sendFile,
  sendImage,
  sendVideo,
  torUploadTimeoutMs,
  uploadContent,
} from './media-sender'
import type { MatrixClient } from './types'

function fakeClient(upload: unknown = 'mxc://srv/media1') {
  matrixFetch.mockReset().mockImplementation(async () => new Response(JSON.stringify(upload)))
  return {
    getHomeserverUrl: () => 'https://matrix.example',
    getAccessToken: () => 'abc',
    uploadContent: vi.fn(async (_file: Blob, opts: { progressHandler?: (i: object) => void }) => {
      opts.progressHandler?.({ loaded: 50, total: 100 })
      return upload
    }),
    sendEvent: vi.fn(
      async (_roomId: string, _type: string, _content: unknown, _txnId?: string) => ({
        event_id: '$sent',
      })
    ),
  }
}

const asClient = (c: ReturnType<typeof fakeClient>) => c as unknown as MatrixClient
const sentContent = (c: ReturnType<typeof fakeClient>) =>
  c.sendEvent.mock.lastCall![2] as Record<string, unknown> & { info: Record<string, unknown> }
const SECRETS = { keys: 'enc-keys', block: 3_000_000, v: 2 }

describe('media-sender', () => {
  let client: ReturnType<typeof fakeClient>
  beforeEach(() => {
    client = fakeClient()
  })

  describe('uploadContent', () => {
    it('обрывает активный запрос и не дублирует отправку при смене маршрута', async () => {
      routing.mode = 'direct'
      const result = uploadContent(asClient(client), new Blob(['x']), {
        onProgress: (bytes) => {
          if (bytes) changeTorRoute()
        },
      })
      await expect(result).rejects.toMatchObject({ name: 'AbortError' })
      expect(matrixFetch.mock.lastCall![1].signal.aborted).toBe(true)
      expect(matrixFetch).toHaveBeenCalledOnce()
      expect(client.uploadContent).not.toHaveBeenCalled()
      expect(client.sendEvent).not.toHaveBeenCalled()
    })

    it('возвращает mxc из строки и из {content_uri}; прогресс доходит, ошибка колбэка не роняет загрузку', async () => {
      const onProgress = vi.fn(() => {
        throw new Error('UI crashed')
      })
      const blob = new Blob(['x'], { type: 'image/png' })
      await expect(uploadContent(asClient(client), blob, { onProgress })).resolves.toBe(
        'mxc://srv/media1'
      )
      expect(onProgress).toHaveBeenCalledWith(1, 1)
      expect(matrixFetch.mock.lastCall![1]).toMatchObject({
        redirect: 'error',
        headers: { 'Content-Type': 'image/png' },
      })

      const objectClient = fakeClient({ content_uri: 'mxc://srv/media2' })
      await expect(uploadContent(asClient(objectClient), blob)).resolves.toBe('mxc://srv/media2')
    })

    it('под Tor файл идёт нашим fetch с токеном, а не XMLHttpRequest SDK', async () => {
      routing.mode = 'wait'
      matrixFetch.mockResolvedValue(
        new Response(JSON.stringify({ content_uri: 'mxc://srv/tor1' }), { status: 200 })
      )
      const onProgress = vi.fn()
      const torClient = {
        ...client,
        getHomeserverUrl: () => 'https://matrix.example/',
        getAccessToken: () => 'tok',
      }
      const blob = new Blob(['12345'], { type: 'image/jpeg' })
      try {
        await expect(
          uploadContent(torClient as unknown as MatrixClient, blob, {
            name: 'фото.jpg',
            onProgress,
          })
        ).resolves.toBe('mxc://srv/tor1')
      } finally {
        routing.mode = 'direct'
      }
      expect(torClient.uploadContent).not.toHaveBeenCalled()
      const [url, init, torOpts] = matrixFetch.mock.lastCall!
      expect(url).toBe(
        'https://matrix.example/_matrix/media/v3/upload?filename=%D1%84%D0%BE%D1%82%D0%BE.jpg'
      )
      expect(init).toMatchObject({
        method: 'POST',
        headers: { Authorization: 'Bearer tok', 'Content-Type': 'image/jpeg' },
        body: blob,
      })
      expect(torOpts).toMatchObject({ timeoutMs: torUploadTimeoutMs(5) })
      expect(onProgress).toHaveBeenCalledWith(5, 5)
    })

    it('предел загрузки через Tor растёт с размером, но не больше 30 минут', () => {
      expect(torUploadTimeoutMs(0)).toBe(120_000)
      expect(torUploadTimeoutMs(10 * 1024 * 1024)).toBe(120_000 + 320_000)
      expect(torUploadTimeoutMs(10 * 1024 * 1024 * 1024)).toBe(30 * 60_000)
    })

    it('ответ без адреса — ошибка', async () => {
      await expect(uploadContent(asClient(fakeClient({})), new Blob(['x']))).rejects.toThrow(
        'Upload content failed'
      )
    })
  })

  it('голосовое: загрузка, длительность в мс, секреты, блок и версия шифрования', async () => {
    const blob = new Blob(['voice'], { type: 'audio/ogg' })
    await sendAudio(asClient(client), '!room', {
      blob,
      duration: 2.345,
      secrets: SECRETS,
      block: 3_000_000,
      txnId: 'm5.5',
    })

    expect(matrixFetch.mock.lastCall![0]).toContain('filename=voice-message')
    expect(matrixFetch.mock.lastCall![1].headers['Content-Type']).toBe('audio/ogg')
    // txnId — в SDK: повтор с ним сервер узнаёт и не создаёт второе событие.
    expect(client.sendEvent).toHaveBeenCalledWith(
      '!room',
      'm.room.message',
      expect.any(Object),
      'm5.5'
    )
    expect(sentContent(client)).toEqual({
      msgtype: 'm.audio',
      body: 'https://media.example/srv/media1',
      url: 'https://media.example/srv/media1',
      info: {
        mimetype: 'audio/ogg',
        size: 5,
        duration: 2345,
        url: 'mxc://srv/media1',
        httpUrl: 'https://media.example/srv/media1',
        secrets: SECRETS,
      },
      'org.matrix.msc3245.voice': {},
      block: 3_000_000,
      version: 2,
    })
  })

  it('голосовое: волна в событии — открытая (как Forta Chat) или под ключом', async () => {
    await sendAudio(asClient(client), '!room', {
      blob: new Blob(['voice']),
      duration: 1,
      waveform: [0, 512, 1024],
    })
    expect(sentContent(client).info).toMatchObject({ waveform: [0, 512, 1024] })
    expect(sentContent(client).info).not.toHaveProperty('waveformEncrypted')

    await sendAudio(asClient(client), '!room', {
      blob: new Blob(['voice']),
      duration: 1,
      secrets: SECRETS,
      waveformEncrypted: 'ab12',
    })
    expect(sentContent(client).info).toMatchObject({ waveformEncrypted: 'ab12' })
    expect(sentContent(client).info).not.toHaveProperty('waveform')
  })

  it('уже загруженное (mxcUrl) не грузится повторно', async () => {
    await sendImage(asClient(client), '!room', {
      mxcUrl: 'mxc://srv/ready',
      width: 640,
      height: 480,
      txnId: 'm6.6',
    })
    expect(client.uploadContent).not.toHaveBeenCalled()
    expect(client.sendEvent.mock.lastCall![3]).toBe('m6.6')
    expect(sentContent(client)).toMatchObject({
      msgtype: 'm.image',
      url: 'https://media.example/srv/ready',
      info: { mimetype: 'image/jpeg', w: 640, h: 480, url: 'mxc://srv/ready' },
    })
  })

  it('видео с миниатюрой и размерами', async () => {
    await sendVideo(asClient(client), '!room', {
      mxcUrl: 'mxc://srv/v',
      name: 'море.mp4',
      duration: 12,
      width: 1920,
      height: 1080,
      thumbnailUrl: 'mxc://srv/thumb',
      thumbnailSecrets: SECRETS,
      thumbnailWidth: 320,
      thumbnailHeight: 180,
      txnId: 'm7.7',
    })
    expect(client.sendEvent.mock.lastCall![3]).toBe('m7.7')
    expect(sentContent(client)).toMatchObject({
      msgtype: 'm.video',
      body: 'море.mp4',
      info: {
        mimetype: 'video/mp4',
        duration: 12_000,
        w: 1920,
        h: 1080,
        thumbnail_url: 'mxc://srv/thumb',
        thumbnail_info: { mimetype: 'image/jpeg', w: 320, h: 180, secrets: SECRETS },
      },
    })
  })

  it('файл: body — JSON для bastyon-chat, filename и url — для Element', async () => {
    const blob = new Blob(['12345678'], { type: 'application/pdf' })
    await sendFile(asClient(client), '!room', {
      blob,
      name: 'отчёт.pdf',
      secrets: SECRETS,
      txnId: 'm8.8',
    })
    expect(client.sendEvent.mock.lastCall![3]).toBe('m8.8')
    const content = sentContent(client)
    expect(JSON.parse(content.body as string)).toEqual({
      name: 'отчёт.pdf',
      type: 'application/pdf',
      size: 8,
      url: 'https://media.example/srv/media1',
      secrets: SECRETS,
    })
    expect(content).toMatchObject({
      msgtype: 'm.file',
      filename: 'отчёт.pdf',
      info: { mimetype: 'application/pdf', size: 8, secrets: SECRETS },
      version: 2,
    })
  })

  it.each([
    ['sendAudio', sendAudio],
    ['sendImage', sendImage],
    ['sendVideo', sendVideo],
    ['sendFile', sendFile],
  ])('%s без файла и без mxcUrl — ошибка, событие не уходит', async (_name, send) => {
    await expect(send(asClient(client), '!room', {})).rejects.toThrow('missing mxcUrl')
    expect(client.sendEvent).not.toHaveBeenCalled()
  })
})

import type { Page, Route } from '@playwright/test'

export const HOST = 'video.e2e.test'
const UUID = '7d1f0c2e-1111-4222-8333-444455556666'
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, Content-Range, X-Upload-Content-Length, X-Upload-Content-Type',
  'Access-Control-Expose-Headers': 'Location, Range',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
}

/** Обложка, присланная в PUT videos/:uuid. */
export interface SentCover {
  thumbnail: boolean
  preview: boolean
  /** Content-Type части с картинкой. */
  type: string
  /**
   * Байты начинаются как JPEG; null — перехват их не видит: Playwright WebKit
   * отдаёт у файла в multipart только заголовки.
   */
  jpegBytes: boolean | null
}

/** Часть multipart-тела по имени поля: тип и байты файла. */
function multipartFile(body: Buffer, field: string): { type: string; data: Buffer } | null {
  const header = body.indexOf(`name="${field}"`)
  if (header < 0) return null
  const start = body.indexOf('\r\n\r\n', header) + 4
  const end = body.indexOf('\r\n--', start)
  const head = body.subarray(header, start).toString('utf8')
  return {
    type: /Content-Type: ([^\r]+)/i.exec(head)?.[1] ?? '',
    data: body.subarray(start, end),
  }
}

interface VideoServer {
  /** Имена, которые приложение отправило в PUT videos/:uuid. */
  renamed: string[]
  covers: SentCover[]
  /**
   * Миниатюра ролика сейчас. Как у PeerTube: при загрузке сервер делает её
   * сам, каждая присланная обложка — новый файл, прежний удаляется.
   */
  thumbnailPath: string
  /** Отпустить придержанный ответ на загрузку. */
  release: () => void
}

/** Подменный видеосервер: вход, канал и квота, возобновляемая загрузка, список, имя. */
/** Обложка, которую подменный сервер «сделал сам». */
export const SERVER_COVER = `https://${HOST}/lazy-static/previews/server-cover.jpg`

export async function useVideoServer(
  page: Page,
  options: { audio?: boolean; coverDelayMs?: number } = {}
): Promise<VideoServer> {
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  const server: VideoServer = {
    renamed: [],
    covers: [],
    thumbnailPath: '/static/thumbnails/auto.jpg',
    release: () => release(),
  }
  let uploaded = false

  const node = (path: string) => new RegExp(`\\.pocketnet\\.app:8899/peertube/${path}`)
  const nodeAnswer = (route: Route, data: unknown) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({ headers: CORS, json: { result: 'success', data } })
  await page.route(node('best'), (route) => nodeAnswer(route, { host: HOST }))
  await page.route(node('roys'), (route) => nodeAnswer(route, { 0: HOST }))

  // В разработке запрос идет через прокси Vite, в готовом клиенте прямо на PeerTube.
  const api = (path: string) => `**/${HOST}/api/v1/${path}`
  await page.route(api('oauth-clients/local'), (route) =>
    route.fulfill({ headers: CORS, json: { client_id: 'cid', client_secret: 'secret' } })
  )
  await page.route(api('users/blockChainAuth'), (route) =>
    route.fulfill({
      headers: CORS,
      json: { externalAuthToken: 'ext', username: 'alice', isNewUser: false },
    })
  )
  await page.route(api('users/token'), (route) =>
    route.fulfill({
      headers: CORS,
      json: {
        access_token: 'AT',
        refresh_token: 'RT',
        expires_in: 3600,
        refresh_token_expires_in: 86400,
      },
    })
  )
  await page.route(api('users/me'), (route) =>
    route.fulfill({
      headers: CORS,
      json: { videoChannels: [{ id: 7 }], videoQuotaDaily: -1, videoQuota: -1 },
    })
  )
  await page.route(api('users/me/video-quota-used'), (route) =>
    route.fulfill({ headers: CORS, json: { videoQuotaUsedDaily: 0, videoQuotaUsed: 0 } })
  )
  await page.route(api('users/me/videos*'), (route) =>
    route.fulfill({
      headers: CORS,
      json: uploaded
        ? {
            total: 1,
            data: [
              {
                id: 42,
                uuid: UUID,
                name: server.renamed.at(-1) ?? 'test-video',
                state: { id: 1 },
                duration: 3,
                thumbnailPath: server.thumbnailPath,
              },
            ],
          }
        : { total: 0, data: [] },
    })
  )
  await page.route(api('videos/upload-resumable*'), async (route) => {
    const method = route.request().method()
    if (method === 'POST') {
      return route.fulfill({
        status: 201,
        headers: { ...CORS, Location: `//${HOST}/api/v1/videos/upload-resumable?upload_id=up1` },
        body: '',
      })
    }
    if (method === 'PUT') {
      await held
      uploaded = true
      return route.fulfill({
        headers: CORS,
        json: { video: { id: 42, uuid: UUID, shortUUID: 'short', isAudio: !!options.audio } },
      })
    }
    return route.fulfill({ headers: CORS, status: 204, body: '' })
  })
  await page.route(api(`videos/${UUID}`), async (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({
        headers: CORS,
        json: { id: 42, uuid: UUID, previewPath: new URL(SERVER_COVER).pathname },
      })
    }
    if (route.request().method() !== 'PUT') return route.fallback()
    const raw = route.request().postDataBuffer() ?? Buffer.alloc(0)
    const body = raw.toString('utf8')
    const name = /name="name"\r\n\r\n([^\r]*)/.exec(body)?.[1]
    if (name) server.renamed.push(name)
    const thumbnail = multipartFile(raw, 'thumbnailfile')
    if (thumbnail) {
      const { type, data } = thumbnail
      // Сервер перекодирует картинку не мгновенно.
      if (options.coverDelayMs) await new Promise((r) => setTimeout(r, options.coverDelayMs))
      server.covers.push({
        thumbnail: true,
        preview: !!multipartFile(raw, 'previewfile'),
        type,
        jpegBytes: data.length ? data[0] === 0xff && data[1] === 0xd8 : null,
      })
      server.thumbnailPath = `/static/thumbnails/cover-${server.covers.length}.jpg`
    }
    return route.fulfill({ headers: CORS, status: 204, body: '' })
  })
  await page.route(`https://${HOST}/api/v1/**`, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fallback()
  )
  await page.route(`https://${HOST}/static/thumbnails/*`, (route) =>
    new URL(route.request().url()).pathname === server.thumbnailPath
      ? route.fulfill({ path: 'e2e/fixtures/test-video.jpg', contentType: 'image/jpeg' })
      : route.fulfill({ status: 404, body: '' })
  )
  await page.route(SERVER_COVER, (route) =>
    route.fulfill({ path: 'e2e/fixtures/test-video.jpg', contentType: 'image/jpeg' })
  )
  return server
}

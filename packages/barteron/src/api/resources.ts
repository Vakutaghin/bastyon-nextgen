// External reads have a smaller scope than the web manifest. Keep the checked
// URL and the URL handed to the platform identical, including on native HTTP.
export const GECKO = 'https://api.coingecko.com/api/v3/simple/price'
export const CROSS = 'https://min-api.cryptocompare.com/data/price'
export const USD_BYN = 'https://api.nbrb.by/exrates/rates/USD?parammode=2'
export const NOMINATIM = 'https://nominatim.openstreetmap.org'
export const TILES = 'https://tile.openstreetmap.org'
export const NOTIFICATIONS = 'https://p2p.back.pocketnet.app/barteron'

function publicResource(url: URL): boolean {
  const path = url.origin + url.pathname
  const q = url.searchParams
  const only = (...names: string[]) =>
    [...q.keys()].every((key) => names.includes(key) && q.getAll(key).length === 1)
  if (path === GECKO)
    return (
      only('ids', 'vs_currencies') &&
      q.get('ids') === 'pocketcoin' &&
      /^[a-z]{3}(,[a-z]{3})*$/.test(q.get('vs_currencies') ?? '')
    )
  if (path === CROSS)
    return (
      only('fsym', 'tsyms') &&
      q.get('fsym') === 'USD' &&
      /^[A-Z]{3}(,[A-Z]{3})*$/.test(q.get('tsyms') ?? '')
    )
  if (url.href === USD_BYN) return true
  if (url.origin === NOMINATIM) {
    if (url.pathname === '/search' && q.get('format') === 'jsonv2')
      return (
        only('q', 'limit', 'format', 'polygon_geojson', 'polygon_threshold', 'accept-language') &&
        !!q.get('q')?.trim() &&
        q.get('limit') === '8' &&
        q.get('polygon_geojson') === '1' &&
        q.get('polygon_threshold') === '0.002'
      )
    if (q.get('format') !== 'json' || q.get('addressdetails') !== '1') return false
    if (url.pathname === '/search')
      return (
        only('q', 'limit', 'format', 'addressdetails', 'accept-language') &&
        !!q.get('q') &&
        /^([1-9]|[1-4]\d|50)$/.test(q.get('limit') ?? '')
      )
    if (url.pathname === '/reverse')
      return (
        only('lat', 'lon', 'zoom', 'format', 'addressdetails', 'accept-language') &&
        q.has('lat') &&
        q.has('lon') &&
        Math.abs(Number(q.get('lat'))) <= 90 &&
        Math.abs(Number(q.get('lon'))) <= 180 &&
        /^(\d|1[0-8])$/.test(q.get('zoom') ?? '')
      )
    return false
  }
  return (
    imageResource(url) ||
    videoResource(url) ||
    (peerTube(url) && /^\/api\/v1\/videos\/[a-f\d-]{36}$/i.test(url.pathname))
  )
}

function peerTube(url: URL) {
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    /^peertube(?:\d+|\.archive)\.pocketnet\.app$/.test(url.host)
  )
}

export function videoResource(url: URL) {
  return (
    peerTube(url) &&
    /^\/(?:static|download)\/streaming-playlists\/hls\/[\w-]+\/[\w.-]+\.(?:m3u8|mp4|m4s|ts)$/.test(
      url.pathname
    )
  )
}

/** Standalone has no Bastyon metadata cache. Resolve only Pocketnet pointers. */
export async function readVideo(url: string, fetcher: typeof fetch = fetch) {
  const match = /^peertube:\/\/(peertube(?:\d+|\.archive)\.pocketnet\.app)\/([a-f\d-]{36})$/i.exec(
    url
  )
  if (!match) return null
  const origin = 'https://' + match[1]
  const response = await createResourceFetch(fetcher)(origin + '/api/v1/videos/' + match[2])
  if (response.status === 404) return null
  if (!response.ok) throw new Error('video_unavailable')
  const original = await response.json()
  if (original?.uuid !== match[2]) throw new Error('invalid_video')
  const thumbnail =
    typeof original.thumbnailPath === 'string' && original.thumbnailPath.startsWith('/static/')
      ? origin + original.thumbnailPath
      : null
  return { link: url, data: { original, thumbnail } }
}

export function imageResource(url: URL): boolean {
  if (url.protocol !== 'https:' || url.search || url.username || url.password || url.hash)
    return false
  if (url.origin === TILES) return /^\/(?:\d|1\d)\/\d{1,6}\/\d{1,6}\.png$/.test(url.pathname)
  if (url.origin === 'https://pocketnet.app:8092') return /^\/i\/[\w.-]+$/.test(url.pathname)
  return (
    peerTube(url) &&
    (/^\/images\/(?:[\w-]{32}\/)?[\w.-]+$/.test(url.pathname) ||
      /^\/static\/(?:thumbnails|previews)\/[\w-]+\.(?:jpg|jpeg|webp|png)$/.test(url.pathname))
  )
}

export function createResourceFetch(
  fetcher: typeof fetch,
  visit?: AbortSignal,
  owner?: () => string | null
): typeof fetch {
  return async (input, init) => {
    if (input instanceof Request) throw new Error('read_only')
    const url = new URL(String(input))
    const method = init?.method ?? 'GET'
    const post =
      method === 'POST' &&
      url.href.startsWith(NOTIFICATIONS + '/') &&
      /^(?:survey\/(?:check|form)|notifications\/messages|(?:telegram|vk)-notifications\/subscriptions(?:\/(?:get|delete))?)$/.test(
        url.href.slice(NOTIFICATIONS.length + 1)
      )
    let headers = init?.headers
    if (post && visit) {
      const address = owner?.()
      if (!address || typeof init?.body !== 'string' || init.body.length > 65536)
        throw new Error('read_only')
      const data = JSON.parse(init.body)
      if (data?.address !== address) throw new Error('read_only')
      const safe = new Headers({ 'Content-Type': 'application/json' })
      if (!url.pathname.startsWith('/barteron/survey/')) {
        const signature = new Headers(headers).get('Signature')
        if (!signature || JSON.parse(signature)?.address !== address) throw new Error('read_only')
        safe.set('Signature', signature)
      }
      headers = safe
    }
    if (
      url.username ||
      url.password ||
      url.hash ||
      (!post && (method !== 'GET' || init?.body != null || !publicResource(url)))
    )
      throw new Error('read_only')
    const controller = new AbortController()
    const cancel = () => controller.abort()
    const check = () => {
      if (controller.signal.aborted || visit?.aborted || init?.signal?.aborted)
        throw new DOMException('Cancelled', 'AbortError')
    }
    check()
    visit?.addEventListener('abort', cancel)
    init?.signal?.addEventListener('abort', cancel)
    const timer = setTimeout(cancel, 16000)
    try {
      const range = videoResource(url) && new Headers(init?.headers).get('Range')
      if (range && !/^bytes=\d{1,12}-\d{1,12}$/.test(range)) throw new Error('invalid_range')
      const options = {
        ...(range ? { headers: { Range: range } } : {}),
        method,
        credentials: 'omit' as const,
        redirect: 'manual' as const,
        maxRedirections: 0,
        signal: controller.signal,
        ...(post ? { headers, body: init?.body } : {}),
      }
      const response = await fetcher(url.href, options)
      check()
      if (
        response.redirected ||
        response.type === 'opaqueredirect' ||
        (response.status >= 300 && response.status < 400)
      )
        throw new Error('redirect_blocked')
      // Keep both abort signals attached until the body has arrived.
      const limit = 16 * 1024 * 1024
      if (Number(response.headers.get('content-length')) > limit) {
        cancel()
        throw new Error('resource_too_large')
      }
      const body = response.status === 204 || response.status === 205 ? null : await response.blob()
      check()
      if (body && body.size > limit) throw new Error('resource_too_large')
      return new Response(body, { status: response.status, headers: response.headers })
    } finally {
      clearTimeout(timer)
      visit?.removeEventListener('abort', cancel)
      init?.signal?.removeEventListener('abort', cancel)
    }
  }
}

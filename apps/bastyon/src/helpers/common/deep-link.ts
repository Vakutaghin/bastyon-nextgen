/**
 * Разбор внешней ссылки (`bastyon://…`, `https://bastyon.com/…`) во внутренний
 * маршрут приложения.
 *
 * Одна функция на все платформы: системная ссылка приходит по-разному —
 * `onOpenUrl` в Tauri, `appUrlOpen` в Capacitor, `?deeplink=` у PWA, — но
 * дальше все ведут себя одинаково.
 *
 * Формы ссылок взяты из legacy (`js/satolist.js`: схема/хост срезаются, а
 * остаток — обычный маршрут приложения), поэтому старые ссылки из постов,
 * чатов и рассылок продолжают работать:
 *   bastyon://post?s=<txid>[&c=<commentTxid>]   — пост (и комментарий)
 *   bastyon://collection?c=<txid>               — коллекция или плейлист
 *   https://bastyon.com/post?s=<txid>&commentid=<c>[&parentid=<p>] — «Поделиться» комментарием
 *   bastyon://index?v=<txid>                    — видео-пост
 *   bastyon://application?id=<appId>[&p=<hex>]  — мини-приложение
 *   bastyon://i?stx=<txid>[&node=…]             — перевод, которым legacy отчитывается в чате
 *   https://bastyon.com/author?address=<адрес>  — профиль (так ссылается прежний клиент)
 *   bastyon://<ник или адрес>                   — профиль
 */

import { barteron, marketPath } from '@nextgen/barteron/identity'
import { parseBasytonLink } from './bastyon-link'

/** Хосты, ссылки на которые считаем своими. */
const APP_HOSTS = new Set([
  'bastyon.com',
  'www.bastyon.com',
  'test.bastyon.com',
  'pocketnet.app',
  'www.pocketnet.app',
  'test.pocketnet.app',
])

/** Схемы приложения. `web+bastyon` — единственное, что разрешают браузеры PWA. */
const APP_SCHEMES = ['bastyon:', 'pocketnet:', 'web+bastyon:']

const HEX64_RE = /^[a-f0-9]{64}$/i
/** Ник профиля: как в маршруте `/:userName`. */
const NICKNAME_RE = /^[A-Za-z0-9_.-]{2,64}$/

/** Legacy кодирует вложенный путь мини-аппы hex'ом (`hexEncode`). */
function decodeHexPath(value: string, legacyBarteron = false): string {
  if (!/^[0-9a-f]+$/i.test(value) || value.length % 2 !== 0) return ''
  let out = ''
  for (let i = 0; i < value.length; i += 2) {
    out += String.fromCharCode(Number.parseInt(value.slice(i, i + 2), 16))
  }
  try {
    return decodeURIComponent(escape(out))
  } catch {
    // Old sdk.js subtracted 0x350 from Cyrillic code units before hex encoding.
    return legacyBarteron
      ? out.replace(/[\xc0-\xff]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x350))
      : out
  }
}

/** Приводит ссылку к `URL`, понимая и схему приложения, и https-хосты. */
function parseAppUrl(raw: string): URL | null {
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return null

  const lower = trimmed.toLowerCase()
  const scheme = APP_SCHEMES.find((s) => lower.startsWith(s))
  if (scheme) {
    // `bastyon://post?s=…` — «хост» здесь на самом деле имя маршрута, поэтому
    // подставляем фиктивный origin и разбираем остаток как путь.
    const rest = trimmed.slice(scheme.length).replace(/^\/+/, '')
    try {
      return new URL(`https://app.local/${rest}`)
    } catch {
      return null
    }
  }

  try {
    const url = new URL(trimmed)
    if (!APP_HOSTS.has(url.hostname.toLowerCase())) return null
    return url
  } catch {
    return null
  }
}

/** Legacy chat receipts, shared transaction views and direct explorer links. */
export function parseTransactionLink(raw: string): string | null {
  if (!/stx=|explorer\/tx\//i.test(raw)) return null
  const url = parseAppUrl(raw)
  return url ? transactionId(url) : null
}

function transactionId(url: URL): string | null {
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null
  const id = /^\/(i|transactionview)\/?$/i.test(url.pathname)
    ? url.searchParams.get('stx')
    : /^\/explorer\/tx\/([a-f0-9]{64})$/.exec(url.pathname)?.[1]
  return id && HEX64_RE.test(id) ? id.toLowerCase() : null
}

/** Разделы приложения, ссылки на которые (`bastyon://wallets`) открываются как есть. */
export const DEEP_LINK_SECTIONS: ReadonlySet<string> = new Set([
  'search',
  'settings',
  'wallets',
  'limits',
  // Страница прежнего приложения bastyon.com/monetization — не профиль с таким ником.
  'monetization',
  'miniapps',
  'explorer',
  'my-videos',
  'paid-subscriptions',
  'my-files',
  'mesh',
  'compose',
  'help',
  'video',
  'audio',
  'library',
])

/** Маршрут поста с опциональным якорем на комментарий (у ответа — и на ветку). */
function postRoute(txid: string, commentId?: string, parentId?: string): string {
  if (!commentId) return `/post/${txid}`
  const thread = parentId ? `&parentid=${parentId}` : ''
  return `/post/${txid}?commentid=${commentId}${thread}`
}

/**
 * Внутренний маршрут для внешней ссылки. `null` — ссылка не наша (или
 * бессмысленная), тогда вызывающий ничего не делает.
 */
export function resolveDeepLink(rawUrl: string): string | null {
  const url = parseAppUrl(rawUrl)
  if (!url) return null

  const base = '/app/' + barteron.id
  if (
    url.pathname === base ||
    url.pathname.startsWith(base + '/') ||
    (url.pathname === '/application' && url.searchParams.get('id') === barteron.id)
  ) {
    const packed = url.searchParams.get('p')
    if (packed !== null && (url.pathname === base || url.pathname === '/application')) {
      const decoded = decodeHexPath(packed, true)
      if (!decoded || decoded.startsWith('//')) return base + '/404'
      const tail = decoded.replace(/^\//, '')
      return base + marketPath(base + '/' + tail)
    }
    if (url.pathname === '/application') return base
    const path = marketPath(url.pathname + url.search + url.hash)
    return path === '/' ? base : base + path
  }

  // Пост/видео — общий парсер с in-app ссылками (`bastyon-link`).
  const post = parseBasytonLink(rawUrl)
  if (post) return postRoute(post.txid, post.commentId, post.parentId)

  const segments = url.pathname.split('/').filter(Boolean)
  const head = (segments[0] ?? '').toLowerCase()
  const params = url.searchParams

  // Мини-приложение: legacy `application?id=<appId>&p=<hex-путь>`.
  if (head === 'application' || head === 'app') {
    const appId = params.get('id') || segments[1] || ''
    if (!appId) return '/'
    const innerPath = decodeHexPath(params.get('p') ?? '').replace(/^\/+/, '')
    const base = `/app/${encodeURIComponent(appId)}`
    return innerPath ? `${base}/${innerPath}` : base
  }

  // Перевод PKOIN: legacy после перевода из чата шлёт туда `i?stx=<txid>`.
  if (head === 'i' || (head === 'transactionview' && params.has('stx'))) {
    const txid = transactionId(url)
    return txid ? `/explorer/tx/${txid}` : '/'
  }

  // Профиль: `profile?address=…`, `author?address=…` (так прежний клиент
  // ссылается на автора) либо просто `bastyon://<ник>`.
  if (head === 'profile' || head === 'user' || head === 'author') {
    const address = params.get('address') || params.get('id') || segments[1] || ''
    return address ? `/${address}` : '/'
  }

  if (head === 'post' && segments.length === 2 && HEX64_RE.test(segments[1]!)) {
    return postRoute(segments[1]!.toLowerCase())
  }

  if (head === 'post' || head === 'index') {
    // Дошли сюда — значит txid не распознан (битая ссылка): открываем ленту,
    // а не «страницу поста» с мусорным id.
    const txid = params.get('s') || params.get('v') || ''
    return HEX64_RE.test(txid) ? postRoute(txid.toLowerCase()) : '/'
  }

  // Коллекция или плейлист: прежний клиент — `collection?c=<txid>`, этот — `/collection/<txid>`.
  if (head === 'collection') {
    const txid = params.get('c') || segments[1] || ''
    return HEX64_RE.test(txid) ? `/collection/${txid.toLowerCase()}` : '/'
  }

  // Известные разделы приложения отдаём как есть.
  if (DEEP_LINK_SECTIONS.has(head)) {
    return url.pathname + url.search
  }

  // Остаток — ник или адрес профиля (`bastyon://alice`).
  if (segments.length === 1 && NICKNAME_RE.test(segments[0]!)) {
    return `/${segments[0]}`
  }

  return segments.length === 0 ? '/' : null
}

/** Barteron in the web version of Bastyon: «Открыть в Bastyon», «Открыть веб-версию». */
import product from '../identity/product.json' with { type: 'json' }
export const BASTYON_APP_URL = 'https://bastyon.com/application?id=' + product.id

/** The host's `hexEncode` (pocketnet.gui `js/lib/apps/sdk.js`): the `p` of an app link. */
export function hexEncode(text: string): string {
  let result = ''
  for (let i = 0; i < text.length; i++) {
    let ch = text.charCodeAt(i)
    if (ch > 0xff) ch -= 0x350
    result += ch.toString(16).padStart(2, '0')
  }
  return result
}

/**
 * Barteron in the web version of Bastyon on this page, as `sdk.get.applink`
 * builds it: a link opened in a browser, or a deal in an outdated Bastyon,
 * goes on to the same page, not to the start.
 */
export function bastyonAppLink(path: string): string {
  const page = path.replace(/^\/+/, '')
  return page
    ? `${BASTYON_APP_URL}&p=${hexEncode(page.replace(/[^\x21-\x7e]+/gu, (part) => encodeURIComponent(part)))}`
    : BASTYON_APP_URL
}

/** Validate without decoding the value passed on to the router. */
export function marketPath(fullPath: string, prefix = '/app/' + product.id): string {
  if (!fullPath.startsWith(prefix)) return '/404'
  const tail = fullPath.slice(prefix.length)
  const path = !tail || /^[?#]/.test(tail) ? '/' + tail : tail
  try {
    if (
      !path.startsWith('/') ||
      path.length > 8192 ||
      [...decodeURIComponent(path)].some((c) => c.charCodeAt(0) < 32 || c === '\\')
    )
      return '/404'
    const parts = path.split(/[?#]/, 1)[0]!.slice(1).split('/')
    if (parts.length > 1 && !parts[0]) return '/404'
    for (const part of parts) {
      const decoded = decodeURIComponent(part)
      if (decoded === '.' || decoded === '..' || /[/:?#]/.test(decoded)) return '/404'
    }
    return path
  } catch {
    return '/404'
  }
}

/** Only internal marketplace destinations are actionable in a chat. */
export function chatLink(line: string) {
  const none = { label: '', path: '' }
  if (
    line.length > 17000 ||
    (!line.startsWith('https://bastyon.com/application?') &&
      !line.startsWith('bastyon://application?'))
  )
    return none
  const query = new URLSearchParams(line.slice(line.indexOf('?') + 1))
  if (
    query.get('id') !== product.id ||
    query.getAll('id').length !== 1 ||
    query.getAll('p').length !== 1
  )
    return none
  const encoded = query.get('p')!
  const path = (
    /^(?:[0-9a-f]{2}){1,8192}$/i.test(encoded)
      ? encoded.replace(/../g, (h) => String.fromCharCode(parseInt(h, 16)))
      : encoded
  ).replace(/^\//, '')
  const label = /^barter\/[a-f0-9]{64}$/i.test(path)
    ? 'chat.offer'
    : path.startsWith('barter/safedeal?')
      ? 'deal.title'
      : path.startsWith('barter/search?')
        ? 'exchanges.chain.title'
        : ''
  return label && marketPath('/' + path, '') === '/' + path ? { label, path: '/' + path } : none
}

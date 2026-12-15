/**
 * Парсер Bastyon-ссылок, вставленных в строку поиска.
 *
 * Назначение узкое: понять, что пользователь вставил URL (а не искал
 * слово), и определить целевой маршрут в новом приложении.
 * В оригинале это `self.app.thislink(value)` (menu/index.js:827-836) —
 * если URL распознан, выполняется прямая навигация, иначе fall back
 * на обычный поиск.
 *
 * Этот модуль НЕ для распознавания ссылок внутри текста сообщений —
 * для этого есть `helpers/common/bastyon-link.ts`, который
 * специализирован на постах/комментах.
 *
 * Что распознаём (ровно то, для чего в новом приложении есть маршрут):
 *
 *   bastyon.com/@name       → профиль /<name>
 *   bastyon.com/<Pxxx…>     → профиль /<address>
 *   bastyon.com/?ss=query   → поиск /search?q=query
 *   bastyon.com/?sst=tags   → поиск /search?q=#tag1+#tag2&type=posts
 *
 *   bastyon.com/post?s=...  -> пост с возможным переходом к комментарию
 *   bastyon.com/index?v=... -> видеопост
 *
 * Допустимые префиксы: `bastyon://`, `https?://(bastyon.com|pocketnet.app|forta.chat)/`,
 * а также короткие формы без схемы — `bastyon.com/...`, `pocketnet.app/...`.
 */

import { resolveDeepLink } from '@/helpers/common/deep-link'
const BASTYON_HOSTS = ['bastyon.com', 'pocketnet.app', 'forta.chat']
/** Pocketnet-адрес: base58, начинается с P, 33-34 символа. Грубая регэкспа. */
const POCKETNET_ADDRESS_RE = /^P[a-km-zA-HJ-NP-Z1-9]{25,40}$/

export type ParsedBastyonInput =
  | { kind: 'post'; path: string }
  | { kind: 'profile'; userName: string }
  | { kind: 'search'; query: string; tagMode: boolean }

/**
 * Пытается превратить введённое значение в один из известных таргетов.
 * Возвращает `null`, если значение — не Bastyon-URL.
 */
export function parseBastyonInput(value: string): ParsedBastyonInput | null {
  const trimmed = value.trim()
  if (!trimmed) return null

  const normalized = normalizeToUrl(trimmed)
  if (!normalized) return null

  let url: URL
  try {
    url = new URL(normalized)
  } catch {
    return null
  }

  if (!BASTYON_HOSTS.includes(url.hostname)) return null

  // 1) Query-параметры ss / sst — старые формы поиска.
  const ss = url.searchParams.get('ss') || (url.pathname === '/search' && url.searchParams.get('q'))
  const sst = url.searchParams.get('sst')
  if (ss && ss.trim()) {
    return { kind: 'search', query: ss.trim(), tagMode: false }
  }
  if (sst && sst.trim()) {
    const tags = sst
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((t) => (t.startsWith('#') ? t : `#${t}`))
      .join(' ')
    return { kind: 'search', query: tags, tagMode: true }
  }

  // Прямые ссылки ведут только на проверенные маршруты поста или профиля.
  const path = url.pathname.replace(/^\/+|\/+$/g, '')
  if (!path) return null

  // Для старых ссылок Forta формат маршрута и параметров поста совпадает.
  if (url.hostname === 'forta.chat') url.hostname = 'bastyon.com'
  const post = resolveDeepLink(url.href)
  if (post?.startsWith('/post/')) return { kind: 'post', path: post }

  const firstSegment = path.split('/')[0] ?? ''
  if (firstSegment === 'post' || firstSegment === 'index') return null

  if (firstSegment.startsWith('@')) {
    let name: string
    try {
      name = decodeURIComponent(firstSegment.slice(1)).trim()
    } catch {
      return null
    }
    if (name) return { kind: 'profile', userName: name }
    return null
  }

  if (['author', 'profile', 'user'].includes(firstSegment)) {
    const address = url.searchParams.get('address')
    if (address && POCKETNET_ADDRESS_RE.test(address)) return { kind: 'profile', userName: address }
  }
  if (POCKETNET_ADDRESS_RE.test(firstSegment)) {
    return { kind: 'profile', userName: firstSegment }
  }

  return null
}

/**
 * Превращает то, что мог ввести пользователь, в полный URL. Поддерживает:
 *   - bastyon://...           → https://bastyon.com/...
 *   - https://host/...        → как есть
 *   - host/path               → https://host/path
 *
 * Возвращает `null`, если строку нельзя осмысленно нормализовать.
 */
function normalizeToUrl(value: string): string | null {
  const lower = value.toLowerCase()

  if (lower.startsWith('bastyon://')) {
    return 'https://bastyon.com/' + value.slice('bastyon://'.length)
  }

  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    return value
  }

  // Короткая форма: host/path без схемы.
  for (const host of BASTYON_HOSTS) {
    if (lower.startsWith(host + '/') || lower === host) {
      return 'https://' + value
    }
  }

  return null
}

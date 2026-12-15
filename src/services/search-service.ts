/**
 * Поиск по нодe Pocketnet (users / posts / tags).
 *
 * Аналог оригинального `psdk.search.get(value, type, start, count, …)` из
 * pocketnet.gui. Сервер использует два RPC-метода:
 *   - `searchusers` — для пользователей; параметры [value, type, fixedBlock, start, count]
 *   - `search`      — для остального; те же позиционные параметры, type ∈ {posts, tags, videos, all}
 *
 * Очистка строки запроса: как в оригинале, убираем всё, кроме букв, цифр, `#`,
 * пробела и подчёркивания. Оригинал знал только буквы `а-я` и `a-z`, и при
 * девяти языках интерфейса это ломало поиск: китайский и корейский запрос
 * становился пустым и не отправлялся, у немецкого, французского, испанского и
 * сербского выпадали буквы (`Müller` → `Mller`), а в русском терялась «ё».
 * Теперь буквой считается буква любого письма (вместе с диакритикой).
 */

import { Buffer } from '@/blockchain/utils/buffer-polyfill'
import { rpcCall, getByPRC } from '@/helpers/api/request'
import { rpcEndpoints } from '@/helpers/api/rpc-endpoints'
import { validateAddress } from '@/blockchain/core/addresses/address-validator'
import { localHash160, toBase58Check } from '@/blockchain/core/addresses/address-hash-utils'
import { POCKETNET_NETWORK } from '@/blockchain/constants/network'
import type { SearchUsersData } from '@/types/rpc-responses/search-users'
import type { SearchPostsData, SearchPost } from '@/types/rpc-responses/search-posts'
import type { SearchTagsData, SearchTag } from '@/types/rpc-responses/search-tags'

const SEARCH_VALUE_FORBIDDEN = /[^\p{L}\p{M}\p{N}# _]+/gu

/**
 * TTL для кеша текущей высоты блока. Берём 30 секунд — pocketnet блок ~60 сек,
 * значение не должно «протухать» между страницами одного запроса, но и не
 * висеть в памяти бесконечно.
 */
const BLOCK_HEIGHT_TTL_MS = 30_000

let cachedBlockHeight: number | null = null
let cachedBlockFetchedAt = 0
let inflightBlockRequest: Promise<number | null> | null = null

/**
 * Возвращает текущую высоту блока с ноды (`getnodeinfo`) для фиксации
 * пагинации поиска. В оригинале это `self.currentBlock` — клиент сам
 * выбирает блок и передаёт его в каждый запрос как `fixedBlock`, чтобы
 * за время листания результаты не «съезжали» из-за добавляющихся постов
 * (satolist.js:16265).
 *
 * Возвращает `null`, если запрос не удался — вызывающий код должен в этом
 * случае fall back на `fixedBlock = 0` (нода вернёт «как есть»).
 */
export async function getCurrentBlockHeight(): Promise<number | null> {
  const now = Date.now()
  if (cachedBlockHeight !== null && now - cachedBlockFetchedAt < BLOCK_HEIGHT_TTL_MS) {
    return cachedBlockHeight
  }
  if (inflightBlockRequest) return inflightBlockRequest

  inflightBlockRequest = (async () => {
    try {
      const response = (await getByPRC({
        method: rpcEndpoints.getNodeInfo,
        parameters: [],
        options: { auth: false },
      } as Parameters<typeof getByPRC>[0])) as {
        data?: { lastblock?: { height?: number } }
        lastblock?: { height?: number }
      } | null
      const data = response?.data ?? response
      const height = data?.lastblock?.height
      if (typeof height === 'number' && height > 0) {
        cachedBlockHeight = height
        cachedBlockFetchedAt = now
        return height
      }
    } catch (e) {
      console.warn('getCurrentBlockHeight failed:', e)
    } finally {
      inflightBlockRequest = null
    }
    return cachedBlockHeight
  })()

  return inflightBlockRequest
}

/** Для тестов: сбросить TTL-кеш блока. */
export function __resetBlockHeightCache(): void {
  cachedBlockHeight = null
  cachedBlockFetchedAt = 0
  inflightBlockRequest = null
}

/** Нормализация поискового запроса (см. satolist.js:16234 в оригинале). */
export function sanitizeSearchQuery(value: string): string {
  return value.normalize('NFC').replace(SEARCH_VALUE_FORBIDDEN, '').trim()
}

export interface SearchPaging {
  /** Смещение в результатах (для пагинации). По умолчанию 0. */
  start?: number
  /** Сколько элементов вернуть. По умолчанию 10. */
  count?: number
  /** Фиксация на блоке — нужна для стабильности пагинации. 0 = последний. */
  fixedBlock?: number
}

/** Публичный ключ аккаунта в hex: сжатый, 33 байта — других у аккаунтов нет. */
const PUBLIC_KEY_RE = /^0[23][0-9a-f]{64}$/i

/**
 * Адрес аккаунта из запроса: сам адрес или публичный ключ, из которого адрес
 * получается так же, как при входе (hash160 → Base58Check с версией `P`).
 * Остальное — `null`, это поиск по имени.
 */
export function accountAddressOf(query: string): string | null {
  const value = query.trim()
  if (PUBLIC_KEY_RE.test(value)) {
    const hash = localHash160(Buffer.from(value, 'hex'))
    return toBase58Check(hash, POCKETNET_NETWORK.pubKeyHash)
  }
  const check = validateAddress(value)
  return check.isValid && check.type === 'p2pkh' ? value : null
}

/**
 * Аккаунт по адресу. `searchusers` ищет только по имени и на адрес отвечает
 * пустым списком, поэтому здесь — лёгкий профиль: имя, аватар, репутация.
 * Нет профиля — адрес без аккаунта, в выдаче пусто.
 */
async function accountByAddress(address: string): Promise<SearchUsersData> {
  const data = await rpcCall<SearchUsersData>({
    method: rpcEndpoints.getUserProfile,
    parameters: [[address], '1'],
    options: { auth: false },
  })
  return Array.isArray(data) ? data.filter((u) => u?.address === address) : []
}

export async function searchUsers(
  query: string,
  paging: SearchPaging = {}
): Promise<SearchUsersData> {
  const { start = 0, count = 10, fixedBlock = 0 } = paging

  const address = accountAddressOf(query)
  if (address) return start > 0 ? [] : accountByAddress(address)

  const value = sanitizeSearchQuery(query)
  if (!value) return []

  const data = await rpcCall<SearchUsersData>({
    method: rpcEndpoints.searchUsers,
    parameters: [value, 'users', fixedBlock, start, count],
    options: { auth: false },
  })

  return Array.isArray(data)
    ? data.filter((user) => typeof user?.address === 'string' && user.address)
    : []
}

/**
 * Посты по словам. `author` — только его посты (поиск в профиле, как у старого
 * клиента: шестой параметр `search`). `keyword` у `getprofilefeed` нода
 * пропускает и отдаёт ленту целиком (проверено 08.11.2026).
 */
export async function searchPosts(
  query: string,
  paging: SearchPaging = {},
  author?: string
): Promise<SearchPost[]> {
  const value = sanitizeSearchQuery(query)
  if (!value) return []

  const { start = 0, count = 10, fixedBlock = 0 } = paging
  const parameters: unknown[] = [value, 'posts', fixedBlock, start, count]
  if (author) parameters.push(author)

  const data = await rpcCall<SearchPostsData>({
    method: rpcEndpoints.search,
    parameters,
    options: { auth: false },
  })

  const rows = data?.posts?.data
  return Array.isArray(rows) ? rows.filter((post) => post && (post.txid || post.hash)) : []
}

/**
 * Объединённого поиска (`search` с type='all') НЕТ: проверено живым
 * запросом к `4.pocketnet.app` — нода на любой запрос отвечает
 * `{ result: 'success', data: {} }` (пустой объект). Метод просто не
 * реализован на текущей версии ноды, поэтому dropdown использует три
 * раздельных хука (searchUsers + searchPosts + searchTags). Подробности и
 * историю см. в SEARCH_TODO §9. Если в будущем нода начнёт поддерживать
 * type='all', формат по-типам известен:
 *   - users → плоский массив (как у `searchusers`)
 *   - posts → `{ data: [...] }`
 *   - tags  → `{ data: [...] }`
 */

export async function searchTags(query: string, paging: SearchPaging = {}): Promise<SearchTag[]> {
  const value = sanitizeSearchQuery(query)
  if (!value) return []

  const { start = 0, count = 10, fixedBlock = 0 } = paging

  const data = await rpcCall<SearchTagsData>({
    method: rpcEndpoints.search,
    parameters: [value, 'tags', fixedBlock, start, count],
    options: { auth: false },
  })

  const raw = data?.tags?.data ?? []
  if (!Array.isArray(raw)) return []
  return raw
    .filter((t) => typeof t?.tag === 'string')
    .map((t) => {
      try {
        return { tag: decodeURIComponent(decodeURIComponent(t.tag)), count: t.count }
      } catch {
        return t
      }
    })
    .filter((t): t is SearchTag => Boolean(t?.tag))
}

// Дополнение постов смежными данными после основной загрузки:
//  1. Контент оригинальных записей для репостов (getrawtransactionwithmessagebyid).
//  2. Оценки текущего пользователя (getpagescores) — для подсветки «уже голосовал».
//  3. Имена авторов последних комментариев — до показа страницы.

import { rpcEndpoints } from '@nextgen/pocketnet/network'
import { getByPRCWithAuth } from '@/helpers/api/request'
import { parsePostRating } from '@/helpers/common/rating-calculator'
import { preloadUserNames } from '@/services/user-names'
import { mergeRepostContent, type AdaptedPost } from '../use-feed'
import type { GetPageScore } from '@/types/rpc-responses/get-page-scores'

const freshCacheHash = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2)

/** Сырой пост ленты: интересует только последний комментарий. */
interface RawWithLastComment {
  lastComment?: { address?: string } | null
}

/**
 * Имена авторов последних комментариев под постами страницы. У такого
 * комментария нода присылает только адрес, и пока имя догружалось, под постом
 * стоял адрес. Старый клиент перед показом ленты догружал этих авторов
 * (`shares.users`) — здесь так же, в запросе страницы, пока крутится загрузка.
 */
export function preloadLastCommentAuthors(
  contents: readonly unknown[] | null | undefined
): Promise<void> {
  return preloadUserNames(
    (contents ?? []).map((post) => (post as RawWithLastComment | null)?.lastComment?.address)
  )
}

/** Сырой пост из API с минимальным набором полей, нужных для enrichment. */
interface RawContentLike {
  repost?: string
  txid?: string
  hash?: string
  id?: string | number
}

/** Возможные обёртки RPC-ответа: голый массив либо `{ data }` / `{ result }`. */
interface RpcArrayEnvelope<T> {
  data?: T[]
  result?: T[]
}

/**
 * Загружает оригинальные посты для репостов и мерджит их в адаптированные посты на месте.
 * Не возвращает ничего — мутирует переданные `adaptedPosts`.
 */
export async function fetchAndMergeRepostOriginals(
  adaptedPosts: AdaptedPost[],
  rawContents: RawContentLike[]
): Promise<void> {
  const repostTxids = [
    ...new Set(rawContents.filter((p) => p.repost).map((p) => p.repost)),
  ] as string[]

  if (repostTxids.length === 0) return

  try {
    const result = (await getByPRCWithAuth({
      method: rpcEndpoints.getRawTransactionWithMessageById,
      parameters: [repostTxids],
      cachehash: freshCacheHash(),
      options: {},
      state: 1,
    })) as RawContentLike[] | RpcArrayEnvelope<RawContentLike>

    const originals = Array.isArray(result) ? result : (result?.data ?? result?.result ?? [])
    // Удалённый оригинал нода отдаёт null — он не должен ронять остальные.
    const originalMap = new Map(
      (Array.isArray(originals) ? originals : [])
        .filter((p): p is RawContentLike => !!p && typeof p === 'object')
        .map((p) => [p.txid || p.hash || p.id, p])
    )

    adaptedPosts.forEach((adapted) => {
      if (!adapted.repost) return
      const orig = originalMap.get(adapted.repost)
      if (orig) mergeRepostContent(adapted, orig)
    })
  } catch (err) {
    console.error('[feed-enrichment] Failed to fetch repost content:', err)
  }
}

/**
 * Подгружает оценки текущего пользователя через getpagescores и проставляет `myVal`
 * найденным постам в `targetPool` (обычно — общий список всех загруженных постов).
 * Запускается асинхронно (fire-and-forget) — основной UI не блокируется.
 *
 * `targetPool` — общий список, чтобы найти посты не только в свежей странице (на случай
 * если они приехали несколькими батчами и оценка пришла на старые).
 */
export function enrichWithUserScores(
  postsToEnrich: AdaptedPost[],
  targetPool: AdaptedPost[],
  userAddress: string
): void {
  const postIds = postsToEnrich.map((p) => p.txid || p.hash).filter(Boolean) as string[]
  if (postIds.length === 0) return

  getByPRCWithAuth({
    method: rpcEndpoints.getPageScores,
    parameters: [postIds, userAddress, []],
    cachehash: freshCacheHash(),
  })
    .then((rawResponse) => {
      // RPC может вернуть массив напрямую / {data} / {result}.
      const scoresResponse = rawResponse as GetPageScore[] | RpcArrayEnvelope<GetPageScore>
      const scores: GetPageScore[] = Array.isArray(scoresResponse)
        ? scoresResponse
        : scoresResponse?.data || scoresResponse?.result || []

      if (!Array.isArray(scores)) return
      scores.forEach((score) => {
        const value = parsePostRating(score.value)
        if (!score.posttxid || !value) return
        const post = targetPool.find((p) => p.txid === score.posttxid || p.hash === score.posttxid)
        if (post) post.myVal = value
      })
    })
    .catch((err) => {
      console.error('[feed-enrichment] Failed to fetch scores:', err)
    })
}

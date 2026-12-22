import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { usePostByTxid } from './use-post-by-txid'

export interface PostDestination {
  postId: string
  commentId?: string
  parentId?: string
  reply?: boolean
}
export function usePostRoute(destination?: PostDestination) {
  const route = useRoute()
  const txid = computed<string>(
    () => destination?.postId ?? (typeof route.params.txid === 'string' ? route.params.txid : '')
  )

  /** Deep-link на конкретный комментарий: `?commentid=...&parentid=...` (legacy-формат). */
  function queryStr(key: string): string | undefined {
    const v = route.query[key]
    return typeof v === 'string' && v ? v : undefined
  }
  const targetCommentId = computed<string | undefined>(() =>
    destination ? destination.commentId : (queryStr('commentid') ?? queryStr('commentId'))
  )
  const targetParentId = computed<string | undefined>(() =>
    destination ? destination.parentId : (queryStr('parentid') ?? queryStr('parentId'))
  )
  /**
   * Открыть форму ответа — страницу открыли кнопкой «Ответить» в уведомлении.
   * Флаг в состоянии истории, а не в адресе: ссылкой на комментарий делятся, и
   * у получателя форма ответа сама открываться не должна.
   */
  const targetReply = computed<boolean>(() => {
    if (destination) return !!destination.reply
    void route.fullPath
    const state: unknown = typeof window !== 'undefined' ? window.history.state : null
    return !!(state && typeof state === 'object' && (state as { reply?: unknown }).reply === true)
  })

  return { txid, targetCommentId, targetParentId, targetReply, ...usePostByTxid(txid) }
}

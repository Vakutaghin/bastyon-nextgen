import type { GetComment } from '@/types/rpc-responses/get-comments'
import type { PostForComments } from './types'
/** Превью в форме комментария обсуждения — для общих правил скрытия. */
export function asLastComment(lc: PostForComments['lastComment']): GetComment | null {
  if (!lc?.id) return null
  return {
    id: lc.id,
    address: lc.address,
    time: lc.time,
    children: lc.children,
    myScore: lc.myScore,
    msg: JSON.stringify({ message: lc.message }),
    scoreUp: lc.scoreUp,
    scoreDown: lc.scoreDown,
    deleted: false,
    blck_cnt_cmt: lc.blockedByPostAuthor ? 1 : undefined,
    userprofile: { name: lc.authorName, address: lc.address, reputation: lc.authorReputation },
  } as GetComment
}

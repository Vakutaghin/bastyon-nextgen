import { isVoteComment } from '@/helpers/content/poll'
import { computed } from 'vue'
import { lastCommentRecipient, useLastComments } from '@/composables/use-comments-queries'
import { userAvatar, userName } from '@/services/user-names'
import type { GetLastComment, CommentMessage } from '@/types/rpc-responses/get-last-comments'

const MESSAGE_TRIM_LENGTH = 120

function parseMessage(msg: string): string {
  if (typeof msg !== 'string' || !msg) return ''
  try {
    const parsed = JSON.parse(msg) as CommentMessage
    return typeof parsed?.message === 'string' ? parsed.message : ''
  } catch {
    return msg
  }
}

function trimText(text: string, maxLen: number): string {
  const plain = text.replace(/\s+/g, ' ').trim()
  return plain.length <= maxLen ? plain : plain.slice(0, maxLen) + '…'
}

export interface DisplayComment {
  id: string
  postid: string
  parentid: string
  authorName: string
  authorAvatar: string | null
  /** Пусто, если комментарий к своему посту. */
  toName: string
  toAvatar: string | null
  message: string
}

export function useRecentComments(visible: (c: GetLastComment) => boolean = () => true) {
  const {
    data: lastCommentsResponse,
    isLoading,
    isError,
    refetch,
    isFetching,
  } = useLastComments(true)
  const comments = computed<GetLastComment[]>(() => {
    const d = lastCommentsResponse.value?.data
    return Array.isArray(d) ? d : []
  })

  const displayComments = computed<DisplayComment[]>(() => {
    const authors = new Set<string>()
    const list: DisplayComment[] = []
    for (const c of comments.value) {
      if (
        !c?.address ||
        !c.id ||
        !c.postid ||
        c.deleted ||
        Number(c.blck_cnt_cmt) === 1 ||
        isVoteComment(c) ||
        !visible(c)
      )
        continue
      const message = parseMessage(c.msg).trim()
      // Один комментарий на автора, как в старом клиенте: иначе серия «👍»
      // одного человека занимала весь блок.
      if (!message || authors.has(c.address)) continue
      authors.add(c.address)
      const to = lastCommentRecipient(c)
      list.push({
        id: c.id,
        postid: c.postid,
        parentid: c.parentid ?? '',
        authorName: userName(c.address),
        authorAvatar: userAvatar(c.address),
        toName: to ? userName(to) : '',
        toAvatar: to ? userAvatar(to) : null,
        message: trimText(message, MESSAGE_TRIM_LENGTH),
      })
    }
    return list
  })

  return { displayComments, isLoading, isError, refetch, isFetching }
}

/**
 * Голосование за комментарии поста: общее — use-comment-voting, здесь ещё
 * последний комментарий (превью под постом в ленте).
 */

import { computed, type Ref } from 'vue'
import type { PostForComments } from '@/features/posts/comments/types'
import {
  scoresWithMyVote,
  useCommentVoting,
  type UseCommentVotingOptions,
} from './use-comment-voting'

export interface UseCommentsScoringOptions extends UseCommentVotingOptions {
  post: PostForComments | Ref<PostForComments>
}

export function useCommentsScoring(opts: UseCommentsScoringOptions) {
  const voting = useCommentVoting(opts)
  const { commentScoreSubmitting, myVote, score } = voting

  const getPost = (): PostForComments => {
    const p = opts.post
    return 'value' in (p as Ref<PostForComments>)
      ? (p as Ref<PostForComments>).value
      : (p as PostForComments)
  }

  // --- Computed flags для lastComment ---
  const lastCommentUserLiked = computed(() => {
    const lc = getPost().lastComment
    return (lc?.myScore ?? 0) > 0 || myVote(lc?.id) === 1
  })
  const lastCommentUserDisliked = computed(() => {
    const lc = getPost().lastComment
    return (lc?.myScore ?? 0) < 0 || myVote(lc?.id) === -1
  })
  /** Счётчики последнего комментария со своей оценкой. */
  const lastCommentScores = computed(() => {
    const lc = getPost().lastComment
    return scoresWithMyVote(lc, myVote(lc?.id))
  })
  const lastCommentCanClickLike = computed(
    () =>
      !lastCommentUserDisliked.value &&
      !lastCommentUserLiked.value &&
      commentScoreSubmitting.value !== 'last'
  )
  const lastCommentCanClickDislike = computed(
    () =>
      !lastCommentUserLiked.value &&
      !lastCommentUserDisliked.value &&
      commentScoreSubmitting.value !== 'last'
  )

  // --- Голосование за lastComment ---
  async function scoreLast(value: 1 | -1) {
    const comment = getPost().lastComment
    if (comment) await score(comment, value, 'last')
  }
  const onLastCommentScoreUp = () => scoreLast(1)
  const onLastCommentScoreDown = () => scoreLast(-1)

  return {
    ...voting,
    lastCommentUserLiked,
    lastCommentUserDisliked,
    lastCommentCanClickLike,
    lastCommentCanClickDislike,
    lastCommentScores,
    onLastCommentScoreUp,
    onLastCommentScoreDown,
  }
}

import { computed, watch, type ComputedRef } from 'vue'
import { useUserRelationsStore } from '@/stores'
import type { CommentConfirm, MentionUser, PostForComments } from './types'
import type { useDiscussion } from './use-discussion'
import {
  buildMentionUsers,
  filterMentionUsers,
} from '@/features/posts/comments/helpers/comments-computed'
import { useCommentsScoring } from '@/features/posts/comments/composables/use-comments-scoring'
import {
  useCommentForm,
  type UseCommentFormOptions,
} from '@/features/posts/comments/composables/use-comment-form'
import { useCommentEditDelete } from '@/features/posts/comments/composables/use-comment-edit-delete'
import { useCommentVisibility } from '@/features/posts/comments/composables/use-comment-visibility'
import { useCommentsWs } from '@/features/posts/comments/composables/use-comments-ws'

type FormElements = Pick<
  UseCommentFormOptions,
  'rootMentionListRef' | 'mentionListRef' | 'rootReplyTextareaRef' | 'replyTextareaRef'
>

export function useDiscussionActions(
  props: { readonly post: PostForComments },
  discussion: ReturnType<typeof useDiscussion>,
  elements: FormElements,
  options: { onComment?: () => void; confirm?: CommentConfirm; refresh?: () => Promise<void> } = {}
) {
  const {
    postId,
    postAuthorAddress,
    currentUserAddress,
    isUserAuthenticated,
    currentUserStateData,
    composerDisableReason,
    loader,
    replies,
  } = discussion
  const scoring = useCommentsScoring({
    confirm: options.confirm,
    post: computed(() => props.post),
    isUserAuthenticated,
    currentUserStateData,
    currentUserAddress,
  })

  const editDelete = useCommentEditDelete({
    confirm: options.confirm,
    postId,
    currentUserAddress,
    postAuthorAddress,
    allComments: loader.allComments,
    repliesByParentId: replies.repliesByParentId,
  })

  const visibility = useCommentVisibility({
    currentUserAddress,
    isDeleted: editDelete.isCommentDeleted,
  })

  watch(
    [currentUserAddress, isUserAuthenticated],
    ([address, authenticated]) => {
      if (address && authenticated) void useUserRelationsStore().init()
    },
    { immediate: true }
  )

  function onComposerFocus() {
    if (isUserAuthenticated.value && postAuthorAddress.value) {
      void useUserRelationsStore().checkBannedBy(postAuthorAddress.value)
    }
  }

  // --- @mention candidates. ---
  const mentionUsers = computed(() =>
    buildMentionUsers(props.post, loader.allComments.value, replies.repliesByParentId.value)
  )

  const filteredMentionUsers: ComputedRef<MentionUser[]> = computed(() =>
    filterMentionUsers(mentionUsers.value, form.mentionQuery.value)
  )

  const form = useCommentForm({
    postId,
    currentUserAddress,
    composerDisableReason,
    allComments: loader.allComments,
    visibleCommentsCount: loader.visibleCommentsCount,
    commentsCollapsed: loader.commentsCollapsed,
    repliesExpanded: replies.repliesExpanded,
    refreshAllComments: () => loader.reloadComments(),
    emitComment: (parentId) => {
      // Ветка открывается при отправке. Не теряем прежние ответы, если
      // до этого пользователь не раскрывал ее вручную.
      if (parentId && !replies.repliesByParentId.value[parentId]) void replies.loadReplies(parentId)
      options.onComment?.()
    },
    ...elements,
    filteredMentionUsers,
  })

  // --- WS (требует уже инициализированный loader). ---
  const ws = useCommentsWs({
    postId,
    isLoading: loader.allCommentsLoading,
    hasLoaded: computed(() => loader.allComments.value !== null),
    isCollapsed: loader.commentsCollapsed,
    reload: options.refresh ?? (() => loader.reloadComments()),
  })

  return { scoring, editDelete, visibility, form, filteredMentionUsers, ws, onComposerFocus }
}

import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { useAuthStore } from '@/blockchain'
import { resolveImageUrl } from '@/helpers/common/url-transformer'
import type { PostForComments } from '@/features/posts/comments/types'
import { useDiscussion } from '@/features/posts/comments/use-discussion'
import { useCommentTarget } from '@/features/posts/comments/use-comment-target'
import { useCommentDisplay } from './composables/use-comment-display'
import { useCommentMenuActions } from '@/features/posts/comments/composables/use-comment-menu-actions'
import { useDiscussionActions } from '@/features/posts/comments/use-discussion-actions'
import { provideCommentTree } from './comment-tree-context'

export function useClassicCommentTree(
  props: {
    post: PostForComments
    targetCommentId?: string
    targetParentId?: string
    targetReply?: boolean
  },
  onComment: () => void,
  onCollapsed: () => void
) {
  const discussion = useDiscussion(props)
  const { postId, loader, replies } = discussion

  const { highlightedCommentId } = useCommentTarget(props, { loader, replies }, openReplyTo)

  // --- Текущий пользователь — аватар/инициал. ---
  const currentUserAvatarUrl = computed<string | null>(() => {
    const url = useAuthStore().getUserAvatarUrl
    if (!url) return null
    return resolveImageUrl(url) || null
  })
  const currentUserInitial = computed<string>(() => {
    const profile = useAuthStore().getUserProfile as { name?: string } | null
    const name = profile?.name
    if (name) return name.charAt(0).toUpperCase()
    const addr = useAuthStore().getUserAddress
    if (addr && typeof addr === 'string') return addr.charAt(0).toUpperCase()
    return '?'
  })

  // --- Template refs для form composable. ---
  const rootMentionListRef = useTemplateRef<unknown>('rootMentionListRef')
  const mentionListRef = ref<unknown>(null)
  const rootReplyTextareaRef = useTemplateRef<unknown>('rootReplyTextareaRef')
  const replyTextareaRef = ref<unknown>(null)

  /** Поле styled-компонента — его $el. */
  function rootTextarea(): HTMLTextAreaElement | null {
    const raw = rootReplyTextareaRef.value as HTMLTextAreaElement | { $el?: HTMLTextAreaElement }
    if (!raw) return null
    return raw instanceof HTMLTextAreaElement ? raw : (raw.$el ?? null)
  }

  const { scoring, editDelete, visibility, form, filteredMentionUsers, ws, onComposerFocus } =
    useDiscussionActions(
      props,
      discussion,
      { rootMentionListRef, mentionListRef, rootReplyTextareaRef, replyTextareaRef },
      { onComment }
    )

  function collapseComments(): void {
    loader.collapseComments()
    onCollapsed()
  }

  // --- Действия меню комментария + permalink-шаринг — в composable. ---
  const { onCommentMenuAction } = useCommentMenuActions({ postId, editDelete })

  // --- Provide контекста дерева комментариев для дочерних узлов. ---
  provideCommentTree({
    loader,
    replies,
    scoring,
    form,
    editDelete,
    visibility,
    display: useCommentDisplay(),
    currentUserAvatarUrl,
    currentUserInitial,
    filteredMentionUsers,
    highlightedCommentId,
    onCommentMenuAction,
  })

  /**
   * Форма ответа на комментарий, как кнопками под ним: корневому — просто
   * ответ, ответу в ветке — с обращением «@имя,», чтобы в общей ветке было
   * видно, кому. Поле — в фокусе: можно сразу писать.
   */
  function openReplyTo(id: string, row: HTMLElement): void {
    const root = loader.allComments.value?.find((c) => c.id === id)
    const nested = root
      ? undefined
      : Object.values(replies.repliesByParentId.value)
          .flat()
          .find((c) => c.id === id)
    if (root) form.onReplyToFirstLevel(root)
    else if (nested) form.onReplyToComment(nested)
    else return
    void nextTick(() => {
      // Плашка ответа — сразу за карточкой комментария, в той же обёртке.
      const field = row.parentElement?.querySelector('textarea')
      if (!field) return
      field.focus({ preventScroll: true })
      const end = field.value.length
      field.setSelectionRange(end, end)
    })
  }

  return {
    ...discussion,
    onComposerFocus,
    currentUserAvatarUrl,
    currentUserInitial,
    filteredMentionUsers,
    form,
    rootTextarea,
    collapseComments,
    ws,
  }
}

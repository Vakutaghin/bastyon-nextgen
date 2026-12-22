import { nextTick, onScopeDispose, ref, useTemplateRef, watch } from 'vue'
import type { useDiscussion } from './use-discussion'

/** Одна цель на открытое обсуждение. Смена ссылки во время запроса меняет только цель. */
export function useCommentTarget(
  props: { targetCommentId?: string; targetParentId?: string; targetReply?: boolean },
  { loader, replies }: Pick<ReturnType<typeof useDiscussion>, 'loader' | 'replies'>,
  openReplyTo?: (id: string, row: HTMLElement) => void
) {
  const commentsRootRef = useTemplateRef<{ $el?: HTMLElement } | HTMLElement>('commentsRootRef')
  const highlightedCommentId = ref<string | null>(null)
  const pending = ref<{ id: string; parent?: string }>()
  let timer: ReturnType<typeof setTimeout> | undefined
  onScopeDispose(() => {
    pending.value = undefined
    clearTimeout(timer)
  })
  watch(
    () => [props.targetCommentId, props.targetParentId] as const,
    ([id, parent]) => {
      clearTimeout(timer)
      highlightedCommentId.value = null
      pending.value = id ? { id, parent } : undefined
      if (id && !loader.allComments.value) void loader.loadAllComments(true)
    },
    { immediate: true }
  )
  // Ждем данные, включая успешный повтор после ошибки, а не опрашиваем DOM по таймеру.
  watch(
    [
      pending,
      loader.allComments,
      commentsRootRef,
      () => replies.repliesByParentId.value[pending.value?.parent ?? ''],
    ],
    async ([target, roots, raw, branch]) => {
      if (!target || !roots || !raw) return
      loader.expandComments()
      loader.showAllComments()
      const { id, parent } = target
      if (parent && parent !== id && roots.some((c) => c.id === parent)) {
        if (!branch) {
          if (!replies.failed.value[parent]) void replies.loadReplies(parent)
          return
        }
        if (!replies.isRepliesExpanded(parent)) replies.toggleRepliesExpanded(parent)
      }
      await nextTick()
      if (pending.value !== target) return
      pending.value = undefined
      const root = raw instanceof HTMLElement ? raw : raw.$el
      const el = root?.querySelector<HTMLElement>('[data-comment-id="' + CSS.escape(id) + '"]')
      if (!el) return
      highlightedCommentId.value = id
      el.scrollIntoView({ block: 'center' })
      timer = setTimeout(() => {
        highlightedCommentId.value = null
      }, 4000)
      if (props.targetReply) openReplyTo?.(id, el)
    },
    { flush: 'post' }
  )
  return { commentsRootRef, highlightedCommentId }
}

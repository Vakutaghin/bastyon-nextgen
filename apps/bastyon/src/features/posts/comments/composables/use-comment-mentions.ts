import { ref, nextTick, type Ref } from 'vue'
import type { MentionUser } from '@/features/posts/comments/types'
import type { UseCommentFormOptions } from './use-comment-form'

export function useCommentMentions(
  opts: UseCommentFormOptions,
  replyDraft: Ref<string>,
  isRootReplyActive: Ref<boolean>,
  saveDraft: (text: string) => void
) {
  const showMentionList = ref(false)
  const mentionQuery = ref('')
  const mentionStartOffset = ref(0)
  const mentionEndOffset = ref(0)
  const mentionHighlightIndex = ref(0)
  const handleReplyInput = (e: Event): void => {
    const el = e.target as HTMLTextAreaElement
    if (!el) return
    const value = el.value
    const pos = el.selectionStart ?? value.length
    const before = value.slice(0, pos)
    const lastAt = before.lastIndexOf('@')
    if (lastAt === -1) {
      showMentionList.value = false
      mentionQuery.value = ''
      return
    }
    const afterAt = before.slice(lastAt + 1)
    if (/\s/.test(afterAt)) {
      showMentionList.value = false
      return
    }
    mentionStartOffset.value = lastAt
    mentionEndOffset.value = pos
    mentionQuery.value = afterAt
    mentionHighlightIndex.value = 0
    showMentionList.value = true
  }

  const scrollMentionHighlightIntoView = (): void => {
    void nextTick(() => {
      requestAnimationFrame(() => {
        const ref = isRootReplyActive.value
          ? opts.rootMentionListRef.value
          : opts.mentionListRef.value
        const raw = Array.isArray(ref) ? ref[0] : ref
        const listEl =
          raw && (raw as HTMLElement).scrollTop !== undefined
            ? (raw as HTMLElement)
            : (raw as { $el?: HTMLElement })?.$el
        if (!listEl || !listEl.children || listEl.clientHeight <= 0) return
        const child = listEl.children[mentionHighlightIndex.value] as HTMLElement | undefined
        if (!child) return
        child.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      })
    })
  }

  const handleMentionKeydown = (e: KeyboardEvent): void => {
    if (showMentionList.value && opts.filteredMentionUsers.value.length > 0) {
      if (e.key === 'Escape') {
        showMentionList.value = false
        e.preventDefault()
        return
      }
      if (e.key === 'ArrowDown') {
        mentionHighlightIndex.value = Math.min(
          mentionHighlightIndex.value + 1,
          opts.filteredMentionUsers.value.length - 1
        )
        void nextTick(() => scrollMentionHighlightIntoView())
        e.preventDefault()
        return
      }
      if (e.key === 'ArrowUp') {
        mentionHighlightIndex.value = Math.max(mentionHighlightIndex.value - 1, 0)
        void nextTick(() => scrollMentionHighlightIntoView())
        e.preventDefault()
        return
      }
      if (e.key === 'Enter') {
        const user = opts.filteredMentionUsers.value[mentionHighlightIndex.value]
        if (user) {
          selectMentionUser(user)
          e.preventDefault()
        }
        return
      }
    }
  }

  const selectMentionUser = (user: MentionUser): void => {
    const insert = `@${user.name} `
    const before = (replyDraft.value || '').slice(0, mentionStartOffset.value)
    const endPos = mentionEndOffset.value
    const after = (replyDraft.value || '').slice(endPos)
    replyDraft.value = before + insert + after
    if (isRootReplyActive.value) saveDraft(replyDraft.value)
    showMentionList.value = false
    mentionQuery.value = ''
    mentionHighlightIndex.value = 0
    void nextTick(() => {
      const ref = isRootReplyActive.value
        ? opts.rootReplyTextareaRef.value
        : opts.replyTextareaRef.value
      const el =
        ref && typeof (ref as HTMLTextAreaElement).focus === 'function'
          ? (ref as HTMLTextAreaElement)
          : (ref as { $el?: HTMLTextAreaElement })?.$el
      if (el && typeof el.focus === 'function') {
        el.focus()
        const newPos = before.length + insert.length
        el.setSelectionRange(newPos, newPos)
      }
    })
  }

  // --- Вставка эмодзи в активную форму (в позицию курсора) ---
  const insertRootEmoji = (emoji: string): void => {
    const current = replyDraft.value || ''
    const raw = isRootReplyActive.value
      ? opts.rootReplyTextareaRef.value
      : opts.replyTextareaRef.value
    const el =
      raw && typeof (raw as HTMLTextAreaElement).focus === 'function'
        ? (raw as HTMLTextAreaElement)
        : ((raw as { $el?: HTMLTextAreaElement } | null)?.$el ?? null)
    const start = el?.selectionStart ?? current.length
    const end = el?.selectionEnd ?? current.length
    replyDraft.value = current.slice(0, start) + emoji + current.slice(end)
    if (isRootReplyActive.value) saveDraft(replyDraft.value)
    void nextTick(() => {
      if (!el || typeof el.focus !== 'function') return
      el.focus()
      const pos = start + emoji.length
      try {
        el.setSelectionRange(pos, pos)
      } catch {
        /* noop */
      }
    })
  }

  return {
    insertRootEmoji,
    showMentionList,
    mentionQuery,
    mentionStartOffset,
    mentionEndOffset,
    mentionHighlightIndex,
    handleReplyInput,
    handleMentionKeydown,
    scrollMentionHighlightIntoView,
    selectMentionUser,
  }
}

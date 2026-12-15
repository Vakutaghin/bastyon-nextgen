import {
  computed,
  inject,
  nextTick,
  onScopeDispose,
  provide,
  shallowRef,
  watch,
  type InjectionKey,
} from 'vue'
import { useI18n } from 'vue-i18n'
import { useCommentMenuActions } from '@/features/posts/comments/composables/use-comment-menu-actions'
import { useDiscussionActions } from '@/features/posts/comments/use-discussion-actions'
import type { useDiscussion } from '@/features/posts/comments/use-discussion'
import type { CommentConfirmation, PostForComments } from '@/features/posts/comments/types'
import type { GetComment } from '@/types/rpc-responses/get-comments'

const key: InjectionKey<ReturnType<typeof createActions>> = Symbol('orbit-discussion')

function createActions(
  props: { readonly post: PostForComments & { pending?: boolean } },
  discussion: ReturnType<typeof useDiscussion>,
  refresh: () => Promise<void>,
  preview?: () => GetComment
) {
  const { t } = useI18n()
  const field = shallowRef<HTMLTextAreaElement | null>(null)
  const mentions = shallowRef<HTMLElement | null>(null)
  const question = shallowRef<CommentConfirmation>()
  const busy = computed(
    () =>
      !!props.post.pending ||
      !discussion.currentUserAddress.value ||
      !!discussion.composerDisableReason.value
  )
  function cancel() {
    const request = question.value
    question.value = undefined
    request?.onCancel?.()
  }
  function confirm(request: CommentConfirmation) {
    cancel()
    question.value = request
  }
  function accept() {
    const request = question.value
    question.value = undefined
    void request?.onOk()
  }
  onScopeDispose(cancel)
  watch([discussion.currentUserAddress, discussion.postId], cancel, { flush: 'sync' })
  const actions = useDiscussionActions(
    props,
    discussion,
    {
      rootReplyTextareaRef: field,
      replyTextareaRef: field,
      rootMentionListRef: mentions,
      mentionListRef: mentions,
    },
    { confirm, refresh }
  )
  const { form, editDelete, visibility } = actions
  const { commentsCollapsed } = discussion.loader
  const target = computed(() => {
    if (form.isRootReplyActive.value) return
    const id = form.replyTarget.value?.commentId
    if (preview && id === preview().id) return preview()
    return id ? editDelete.findCommentById(id) : undefined
  })
  const inlineId = computed(() => {
    const c = target.value
    if (!c || commentsCollapsed.value) return
    if (c.parentid && !discussion.replies.isRepliesExpanded(c.parentid)) return
    if (preview && preview().id === (c.parentid || c.id)) return c.id
    return discussion.visibleComments.value.some((item) => item.id === (c.parentid || c.id))
      ? c.id
      : undefined
  })
  const canSend = computed(
    () =>
      !busy.value &&
      (form.isRootReplyActive.value ||
        (!!target.value && editDelete.canInteractWithComment(target.value)))
  )
  function discard(next: () => void) {
    confirm({
      title: t('commentsMsg.discardEditTitle'),
      content: t(
        form.replyImages.value.length
          ? 'comments.cancelConfirmDraft'
          : 'comments.cancelConfirmMessage'
      ),
      okText: t('comments.yesCancel'),
      cancelText: t('comments.no'),
      danger: true,
      onOk: next,
    })
  }
  function closeReply() {
    form.requestCloseReply()
    if (form.showCancelReplyModal.value) {
      form.showCancelReplyModal.value = false
      discard(form.confirmCancelReply)
    }
  }
  function reply(comment: GetComment, mention = false) {
    if (
      busy.value ||
      form.replySubmitting.value ||
      !editDelete.canInteractWithComment(comment) ||
      visibility.shouldHideContent(comment)
    )
      return
    function open() {
      if (mention) form.onReplyToComment(comment)
      else form.onReplyToSecondLevel(comment)
      void nextTick(() => {
        const el = field.value
        if (!el) return
        el.focus({ preventScroll: true })
        el.setSelectionRange(el.value.length, el.value.length)
        el.form?.scrollIntoView({ block: 'nearest' })
      })
    }
    const draft = form.replyDraft.value
    const changed =
      !form.isRootReplyActive.value && draft.trim() && draft !== form.replyTarget.value?.prefix
    if (
      !form.isReplyPanelOpen(comment.id) &&
      (changed || form.replyImages.value.length || form.replyImagesProcessing.value)
    )
      discard(open)
    else open()
  }
  function openTarget(id: string) {
    const item = editDelete.findCommentById(id)
    if (item) reply(item, !!item.parentid)
  }
  return {
    ...actions,
    ...useCommentMenuActions({ postId: discussion.postId, editDelete }),
    question,
    accept,
    cancel,
    field,
    mentions,
    inlineId,
    target,
    closeReply,
    reply,
    openTarget,
    canSend,
    canWrite: computed(() => !busy.value),
    authenticated: discussion.isUserAuthenticated,
  }
}

export function provideCommentActions(...args: Parameters<typeof createActions>) {
  const actions = createActions(...args)
  provide(key, actions)
  return actions
}

export function useCommentActions() {
  const actions = inject(key)
  if (!actions) throw new Error('Missing discussion')
  return actions
}

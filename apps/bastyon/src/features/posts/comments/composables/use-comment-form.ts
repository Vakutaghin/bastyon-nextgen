/**
 * Форма ответа на пост / комментарий + @mention-меню.
 *
 * Управляет:
 * - replyTarget (root | ветка), replyDraft (текст), картинки, submit state
 * - mention state: showMentionList, mentionQuery, highlightIndex, текстовые offsets
 * - sendReply: загрузка картинок + optimistic pending + sendNewComment +
 *   reconcile через refreshAllComments
 *
 * Ссылки на textarea/mention-list передаются caller-ом через refs (компонент
 * держит шаблонные ref-ы и пробрасывает их сюда — для фокуса/скролла после
 * выбора mention).
 */

import { preventReloadWhile } from '@/features/navigation/reload-guard'
import { useCommentMentions } from './use-comment-mentions'
import { userErrorText } from '@/helpers/common/user-error'
import {
  ref,
  computed,
  reactive,
  watch,
  onScopeDispose,
  getCurrentScope,
  type Ref,
  type ComputedRef,
} from 'vue'
import { appToast } from '@/services/toast/app-toast'
import { t } from '@/i18n'
import { haptic } from '@/helpers/common/haptics'
import { resolvePostTitleFromPost } from '@/helpers/common/post-title-resolver'
import { useCommentsStore, useNotificationsStore, usePostsStore } from '@/stores'
import { PENDING_COMMENT_TTL_MS } from '@/stores/comments-store'
import { sendNewComment } from '@/features/posts/comments/comment-sender'
import { commentBodyFits } from '@/features/posts/comments/comment-payload'
import { isCommentLengthValid, getCommentLengthHint } from '@/features/posts/comments/helpers'
import { COMMENTS_PAGE_SIZE, COMMENTS_ALREADY_SHOWN } from '@/features/posts/comments/consts'
import { readCommentDraft, writeCommentDraft, clearCommentDraft } from './comment-draft-storage'
import { imageFilesFromClipboard, useCommentImages } from './use-comment-images'
import type { GetComment } from '@/types/rpc-responses/get-comments'
import { userNameIfKnown } from '@/services/user-names'
import type { MentionUser } from '@/features/posts/comments/types'
import type { DisableReason } from '@/features/posts/comments/visibility'

export interface UseCommentFormOptions {
  postId: Ref<string>
  currentUserAddress: Ref<string>
  composerDisableReason: Ref<DisableReason | null> | ComputedRef<DisableReason | null>
  /** Загруженные комменты — для нужд UX после отправки (раскрыть список). */
  allComments: Ref<GetComment[] | null>
  visibleCommentsCount: Ref<number>
  commentsCollapsed: Ref<boolean>
  repliesExpanded: Ref<Record<string, boolean>>
  refreshAllComments: () => Promise<void>
  emitComment: (parentId: string) => void
  /** Шаблонные ref-ы из компонента — для скролла и фокуса. */
  rootMentionListRef: Ref<unknown>
  mentionListRef: Ref<unknown>
  rootReplyTextareaRef: Ref<unknown>
  replyTextareaRef: Ref<unknown>
  /** Лист mention-пользователей и фильтрованная версия — провайдит caller. */
  filteredMentionUsers: ComputedRef<MentionUser[]>
}

// Одна операция на аккаунт и пост, даже когда открыты две карточки.
const sending = reactive(new Set<string>())

export function useCommentForm(opts: UseCommentFormOptions) {
  const replyTarget = ref<{ commentId: string; parentId: string; prefix: string } | null>(null)
  const replyDraft = ref('')
  const showCancelReplyModal = ref(false)
  const sendingKey = computed(() =>
    JSON.stringify([opts.currentUserAddress.value, opts.postId.value])
  )
  const replySubmitting = computed(() => sending.has(sendingKey.value))
  /** Картинки формы — одни на корневую форму и плашку ответа: открыта одна. */
  const images = useCommentImages()
  /** Картинки грузятся перед отправкой: текст и список картинок не меняются. */
  const replyUploading = ref(false)
  preventReloadWhile(
    () =>
      replySubmitting.value ||
      replyUploading.value ||
      images.processing.value > 0 ||
      images.hasImages.value ||
      (!!replyTarget.value && !!replyDraft.value.trim())
  )
  /** Есть что отправить: текст или картинка. */
  const hasReplyContent = computed(
    () => !!(replyDraft.value || '').trim() || images.hasImages.value
  )

  // --- Черновик корневого комментария: автосохранение в localStorage ---
  // Сохраняется только текст корневой формы (composer к посту) по ключу postId,
  // переживает unmount карточки. Логика персиста — в comment-draft-storage.
  // Владелец черновика — текущий адрес (caller провайдит его же для формы).
  const draftOwner = (): string => opts.currentUserAddress.value
  const readSavedDraft = (): string =>
    opts.currentUserAddress.value ? readCommentDraft(draftOwner(), opts.postId.value) : ''
  const writeSavedDraft = (text: string): void => {
    if (draftOwner()) writeCommentDraft(draftOwner(), opts.postId.value, text)
  }
  const clearSavedDraft = (): void => {
    if (draftOwner()) clearCommentDraft(draftOwner(), opts.postId.value)
  }

  // Восстанавливаем черновик корневой формы при создании композабла (mount карточки):
  // на этом этапе replyTarget === null → активна корневая форма, бар покажет текст.
  const savedRootDraft = readSavedDraft()
  if (savedRootDraft) replyDraft.value = savedRootDraft

  const replyPanelKey = computed(() => {
    const t = replyTarget.value
    if (!t) return 'closed'
    return `${t.commentId}:${t.prefix ? 'author' : 'empty'}`
  })

  const isRootReplyActive = computed(
    () => replyTarget.value === null || replyTarget.value.parentId === ''
  )

  const {
    showMentionList,
    mentionQuery,
    mentionStartOffset,
    mentionEndOffset,
    mentionHighlightIndex,
    handleReplyInput,
    handleMentionKeydown,
    scrollMentionHighlightIntoView,
    selectMentionUser,
    insertRootEmoji,
  } = useCommentMentions(opts, replyDraft, isRootReplyActive, writeSavedDraft)
  const rootLengthHint = computed(() => getCommentLengthHint(replyDraft.value || ''))
  const rootLengthValid = computed(() => isCommentLengthValid(replyDraft.value || ''))

  const isReplyPanelOpen = (commentId: string): boolean =>
    replyTarget.value?.commentId === commentId

  // --- Открытие/закрытие формы ---
  const openReplyToPost = (): void => {
    replyTarget.value = { commentId: 'root', parentId: '', prefix: '' }
    // Восстанавливаем сохранённый черновик корневой формы, если он есть.
    // Картинки в черновике не хранятся: они были у закрытой плашки ответа.
    replyDraft.value = readSavedDraft()
    images.clear()
    showCancelReplyModal.value = false
    showMentionList.value = false
    mentionQuery.value = ''
    mentionHighlightIndex.value = 0
  }

  const openReplyEmpty = (commentId: string, parentId: string): void => {
    const sameComment = replyTarget.value?.commentId === commentId
    const oldPrefix = replyTarget.value?.prefix || ''
    replyTarget.value = { commentId, parentId, prefix: '' }
    showCancelReplyModal.value = false
    showMentionList.value = false
    mentionQuery.value = ''
    mentionHighlightIndex.value = 0
    if (sameComment && oldPrefix && (replyDraft.value || '').startsWith(oldPrefix)) {
      replyDraft.value = (replyDraft.value || '').slice(oldPrefix.length).trim()
    } else if (!sameComment) {
      replyDraft.value = ''
      images.clear()
    }
  }

  const openReplyToAuthor = (commentId: string, parentId: string, authorName: string): void => {
    const prefix = authorName ? `@${authorName}, ` : ''
    const sameComment = replyTarget.value?.commentId === commentId
    replyTarget.value = { commentId, parentId, prefix }
    showCancelReplyModal.value = false
    showMentionList.value = false
    mentionQuery.value = ''
    mentionHighlightIndex.value = 0
    if (sameComment && !(replyDraft.value || '').startsWith(prefix)) {
      replyDraft.value = prefix + (replyDraft.value || '')
    } else if (!sameComment) {
      replyDraft.value = prefix
      images.clear()
    }
  }

  const closeReply = (): void => {
    const restore = !isRootReplyActive.value
    replyTarget.value = null
    replyDraft.value = restore ? readSavedDraft() : ''
    images.clear()
    showCancelReplyModal.value = false
    showMentionList.value = false
    mentionQuery.value = ''
  }

  // После смены аккаунта, поста или закрытия формы отложенная загрузка
  // не должна запускать транзакцию или восстанавливать чужой текст.
  let disposed = false
  let generation = 0
  watch(
    [opts.currentUserAddress, opts.postId],
    () => {
      generation++
      closeReply()
      replyDraft.value = readSavedDraft()
    },
    { flush: 'sync' }
  )
  if (getCurrentScope())
    onScopeDispose(() => {
      disposed = true
      images.clear()
    })

  const requestCloseReply = (): void => {
    const typed =
      (replyDraft.value || '').trim() && replyDraft.value !== (replyTarget.value?.prefix || '')
    if (typed || images.hasImages.value || images.processing.value) {
      showCancelReplyModal.value = true
    } else {
      closeReply()
    }
  }

  // --- Картинки ---
  /** Файлы с кнопки «Прикрепить картинку». Пока идёт загрузка, список не трогаем. */
  const addReplyImages = (files: FileList | File[]): void => {
    if (replyUploading.value) return
    void images.addFiles(files)
  }

  const removeReplyImage = (id: string): void => {
    if (replyUploading.value) return
    images.remove(id)
  }

  /** Вставка в поле: картинка из буфера прикладывается, текст вставляется как обычно. */
  const handleReplyPaste = (e: ClipboardEvent): void => {
    const files = imageFilesFromClipboard(e)
    if (!files.length) return
    e.preventDefault()
    addReplyImages(files)
  }

  const confirmCancelReply = (): void => {
    if (isRootReplyActive.value) clearSavedDraft()
    closeReply()
  }

  // --- @mentions ---
  const onRootBarFocus = (): void => {
    if (!replyTarget.value) replyTarget.value = { commentId: 'root', parentId: '', prefix: '' }
    else if (!isRootReplyActive.value) openReplyToPost()
  }

  const handleRootReplyInput = (e: Event): void => {
    if (!isRootReplyActive.value) return
    onRootBarFocus()
    const el = e.target as HTMLTextAreaElement
    if (el) {
      replyDraft.value = el.value
      // Персистим только корневой черновик (ответы на ветки эфемерны).
      writeSavedDraft(el.value)
    }
    handleReplyInput(e)
  }

  const handleReplyKeydown = (e: KeyboardEvent): void => {
    if (e.isComposing) return
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      if (hasReplyContent.value && replyTarget.value && !replySubmitting.value) {
        void sendReply()
      }
      return
    }
    handleMentionKeydown(e)
  }

  // --- Отправка ---
  const uploadReplyImages = async (): Promise<string[] | null> => {
    replyUploading.value = true
    try {
      return await images.uploadAll()
    } catch (e) {
      console.warn('[comments] image upload failed', e)
      appToast.error({
        message: t('commentsMsg.imageUploadError'),
        ...(e instanceof Error ? { description: e.message } : {}),
      })
      return null
    } finally {
      replyUploading.value = false
    }
  }

  const sendReply = async (): Promise<void> => {
    if (replySubmitting.value || disposed) return
    const key = sendingKey.value
    sending.add(key)
    try {
      await submit()
    } finally {
      sending.delete(key)
    }
  }

  const submit = async (): Promise<void> => {
    const text = (replyDraft.value || '').trim()
    if (!hasReplyContent.value) return
    // Картинка ещё сжимается: без неё отправлять нельзя, с ней — рано.
    if (images.processing.value > 0) return
    if (!isCommentLengthValid(text)) {
      appToast.error({ message: t('commentsMsg.tooLong') })
      return
    }
    const disableReason = opts.composerDisableReason.value
    if (disableReason) {
      appToast.error({ message: disableReason.message })
      return
    }
    const owner = opts.currentUserAddress.value
    const post = opts.postId.value
    if (!owner || !post) return
    const session = generation
    const target = replyTarget.value
    const isRootComment = isRootReplyActive.value
    if (!isRootComment && !replyTarget.value) return
    const parentId = isRootComment ? '' : replyTarget.value!.parentId
    const answerId = isRootComment ? '' : replyTarget.value!.commentId
    const replyTargetSnapshot = replyTarget.value ? { ...replyTarget.value } : null

    // Картинки — до оптимистичной вставки: грузятся секунды, и форма с
    // картинками остаётся на месте, пока они не загрузятся. Без картинок
    // ждать нечего: форма закрывается сразу, как раньше.
    const imageUrls = images.hasImages.value ? await uploadReplyImages() : []
    if (
      !imageUrls ||
      disposed ||
      session !== generation ||
      target !== replyTarget.value ||
      opts.composerDisableReason.value
    ) {
      return
    }
    // Предел ноды — в байтах, и адреса картинок в него входят.
    if (!commentBodyFits({ message: text, url: '', images: imageUrls, info: '' })) {
      appToast.error({
        message: t(imageUrls.length ? 'commentsMsg.tooLongWithImages' : 'commentsMsg.tooLong'),
      })
      return
    }

    // Оптимистичный insert: показать комментарий со значком часов сразу
    const localId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const commentsStore = useCommentsStore()
    const postsStore = usePostsStore()
    const { title: postTitle } = resolvePostTitleFromPost(
      postsStore.getPostByShareId(opts.postId.value)
    )
    commentsStore.addPending({
      id: localId,
      postId: opts.postId.value,
      message: text,
      ...(imageUrls.length ? { images: imageUrls } : {}),
      parentId: parentId || '',
      answerId: answerId || '',
      address: owner,
      createdAt: Date.now(),
      expiresAt: Date.now() + PENDING_COMMENT_TTL_MS,
      postTitle: postTitle || undefined,
    })

    // Авто-разворот для корневого / автоподнятие ветки для ответа
    if (isRootComment) {
      if (opts.allComments.value == null) opts.allComments.value = []
      if (opts.commentsCollapsed.value) opts.commentsCollapsed.value = false
      const minVisible = COMMENTS_ALREADY_SHOWN + COMMENTS_PAGE_SIZE
      if (opts.visibleCommentsCount.value < minVisible) {
        opts.visibleCommentsCount.value = minVisible
      }
    } else if (parentId) {
      opts.repliesExpanded.value = { ...opts.repliesExpanded.value, [parentId]: true }
    }

    closeReply()
    const afterClose = replyDraft.value
    opts.emitComment(parentId)

    const refreshPromise = isRootComment
      ? opts.refreshAllComments().catch((err) => {
          console.warn('[comments] refresh after send failed', err)
        })
      : Promise.resolve()

    try {
      const txid = await sendNewComment(post, parentId, answerId, text, imageUrls)
      haptic('small')
      if (isRootComment && readCommentDraft(owner, post).trim() === text)
        clearCommentDraft(owner, post)
      if (session !== generation) return
      appToast.success({ message: t('commentsMsg.sendSuccess') })
      if (txid) {
        commentsStore.replacePendingId(post, localId, txid)
      }
      // Ответили на комментарий — в уведомлении о нём сразу «Вы ответили».
      if (answerId) useNotificationsStore().markAnswered(answerId)
      await refreshPromise
    } catch (e) {
      commentsStore.removePending(post, localId)
      if (session !== generation) return
      appToast.error({ message: userErrorText(e, t('commentsMsg.sendError')) })
      if (
        disposed ||
        replyTarget.value ||
        replyDraft.value !== afterClose ||
        images.hasImages.value
      )
        return
      if (replyTargetSnapshot) {
        replyTarget.value = replyTargetSnapshot
      } else if (isRootComment) {
        replyTarget.value = { commentId: 'root', parentId: '', prefix: '' }
      }
      replyDraft.value = text
      // Картинки возвращаются адресами: второй раз их грузить не придётся.
      images.restore(imageUrls)
    }
  }

  // --- Reply-to helpers для разных уровней (используются в template) ---
  const onReplyToFirstLevel = (comment: GetComment): void => {
    openReplyEmpty(comment.id, comment.id)
  }
  const onReplyToAuthorFirstLevel = (comment: GetComment): void => {
    openReplyToAuthor(comment.id, comment.id, userNameIfKnown(comment.address, comment.userprofile))
  }
  // Ответ на ответ (второй уровень): как в legacy, `parentid` — корневой
  // комментарий ветки, `answerid` — сам ответ. Раньше сюда уходил
  // `parentid = reply.id` (третий уровень): нода принимала tx, но ни pending,
  // ни `getcomments(post, root)` такой комментарий не показывали (K4).
  const onReplyToSecondLevel = (reply: GetComment): void => {
    openReplyEmpty(reply.id, reply.parentid || reply.id)
  }
  const onReplyToComment = (reply: GetComment): void => {
    openReplyToAuthor(
      reply.id,
      reply.parentid || reply.id,
      userNameIfKnown(reply.address, reply.userprofile)
    )
  }

  return {
    replyTarget,
    replyDraft,
    showCancelReplyModal,
    showMentionList,
    mentionQuery,
    mentionStartOffset,
    mentionEndOffset,
    mentionHighlightIndex,
    replySubmitting,
    replyUploading,
    replyImages: images.images,
    replyImagesProcessing: images.processing,
    replyImagesFull: images.full,
    hasReplyContent,
    replyPanelKey,
    isRootReplyActive,
    rootLengthHint,
    rootLengthValid,
    isReplyPanelOpen,
    openReplyToPost,
    openReplyEmpty,
    openReplyToAuthor,
    closeReply,
    requestCloseReply,
    confirmCancelReply,
    addReplyImages,
    removeReplyImage,
    handleReplyPaste,
    onRootBarFocus,
    handleRootReplyInput,
    handleReplyInput,
    handleReplyKeydown,
    scrollMentionHighlightIntoView,
    selectMentionUser,
    insertRootEmoji,
    sendReply,
    onReplyToFirstLevel,
    onReplyToAuthorFirstLevel,
    onReplyToSecondLevel,
    onReplyToComment,
  }
}

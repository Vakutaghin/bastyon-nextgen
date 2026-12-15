import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { useCommentsStore, useUserRelationsStore } from '@/stores'
import { isVoteComment } from '@/helpers/content/poll'
import { usePollVotesStore } from '@/stores/poll-votes-store'
import type { GetComment } from '@/types/rpc-responses/get-comments'
import type { PostForComments } from './types'
import { getCommentPostingDisableReason, type DisableReason } from './visibility'
import { buildSortedComments, stabilizeOrder } from './helpers/comments-computed'
import { pendingToGetComment } from './helpers/pending-comments'
import { useCommentsLoader } from './composables/use-comments-loader'
import { useCommentsReplies } from './composables/use-comments-replies'
import { COMMENTS_ALREADY_SHOWN, COMMENTS_PAGE_SIZE } from './consts'

export function useCommentAccount() {
  const currentUserAddress = computed<string>(() => {
    const addr = useAuthStore().getUserAddress
    return typeof addr === 'string' ? addr : ''
  })

  const isUserAuthenticated = computed<boolean>(() => useAuthStore().isUserAuthenticated)

  const currentUserStateData = computed<
    import('@/types/rpc-responses/user-state').UserState | null
  >(() => {
    const profile = useAuthStore().getUserProfile as
      | (import('@/types/rpc-responses/user-state').UserState & { reputation?: number })
      | null
    return profile ?? null
  })

  return { currentUserAddress, isUserAuthenticated, currentUserStateData }
}

export function useDiscussion(props: { readonly post: PostForComments }) {
  const { t } = useI18n()
  const commentSortOptions = computed(() => [
    { value: 'interesting', label: t('comments.sortInteresting') },
    { value: 'newest', label: t('comments.sortNewest') },
    { value: 'oldest', label: t('comments.sortOldest') },
  ])

  // --- Базовая идентификация поста / пользователя. ---
  const postId = computed<string>(
    () => props.post.txid || props.post.hash || String(props.post.id || '')
  )

  const { currentUserAddress, isUserAuthenticated, currentUserStateData } = useCommentAccount()
  const postAuthorAddress = computed<string>(() => {
    // Адаптированный пост держит адрес в `author.address`; плоский `address`
    // приходит только из сырых ответов ноды — оставлен как запасной путь (V31).
    const p = props.post as PostForComments & { address?: string }
    const fromAuthor = p?.author?.address
    if (typeof fromAuthor === 'string' && fromAuthor) return fromAuthor
    return typeof p?.address === 'string' ? p.address : ''
  })

  const composerDisableReason = computed<DisableReason | null>(() => {
    // #34: автор поста заблокировал текущего пользователя → запрет комментировать.
    if (
      isUserAuthenticated.value &&
      postAuthorAddress.value &&
      useUserRelationsStore().isBannedBy(postAuthorAddress.value)
    ) {
      return { kind: 'banned', message: t('commentsMsg.disableBannedByAuthor') }
    }
    return getCommentPostingDisableReason(isUserAuthenticated.value, currentUserStateData.value)
  })

  const loader = useCommentsLoader({
    postId,
    getSortedLength: (): number => sortedComments.value.length,
  })
  const replies = useCommentsReplies({ postId })
  // --- Вычисляемые списки. ---
  const pendingRootComments = computed<GetComment[]>(() => {
    const list = useCommentsStore().getPendingForPost(postId.value)
    if (!list.length) return []
    return list.filter((p) => !p.parentId).map((p) => pendingToGetComment(p))
  })

  const freshlySortedComments = computed<GetComment[]>(() =>
    buildSortedComments(
      loader.allComments.value,
      pendingRootComments.value,
      loader.commentsSortOrder.value,
      currentUserAddress.value || undefined,
      postAuthorAddress.value || undefined
    )
  )

  /** Комментарий из превью, который после раскрытия должен остаться первым. */
  const pinnedFirstId = ref<string | null>(null)
  /** Человек сам сменил сортировку — только тогда список собирается заново. */
  const sortEpoch = ref(0)
  let sortEpochSeen = 0

  // Показанные комментарии не переставляются сами: новые и обновлённые данные
  // (WS, оценки, свой комментарий) встают в уже видимый порядок.
  const sortedComments: import('vue').ComputedRef<GetComment[]> = computed<GetComment[]>(
    (previous) => {
      const fresh = freshlySortedComments.value
      const restart = sortEpoch.value !== sortEpochSeen
      sortEpochSeen = sortEpoch.value
      const shown = restart || !previous ? null : previous.map((c) => c.id)
      const order = stabilizeOrder(
        shown,
        fresh.map((c) => c.id),
        pinnedFirstId.value
      )
      const byId = new Map(fresh.map((c) => [c.id, c]))
      return order.map((id) => byId.get(id)!)
    }
  )
  const visibleComments = computed<GetComment[]>(() =>
    sortedComments.value.slice(0, loader.visibleCommentsCount.value)
  )

  const remainingCommentsCount = computed<number>(() =>
    Math.max(0, sortedComments.value.length - loader.visibleCommentsCount.value)
  )

  const hasMoreCommentsToShow = computed<boolean>(() => remainingCommentsCount.value > 0)

  // Голоса в опросе нода считает комментариями, а в обсуждении их нет.
  const pollVotes = usePollVotesStore()
  const voteCommentsCount = computed<number>(() => {
    const loaded = loader.allComments.value
    return loaded ? loaded.filter(isVoteComment).length : pollVotes.voteCommentsFor(postId.value)
  })
  watch(loader.allComments, (loaded) => {
    if (loaded) pollVotes.setVoteComments(postId.value, voteCommentsCount.value)
  })
  const totalCommentsCount = computed<number>(() =>
    Math.max(0, (props.post.comments ?? 0) - voteCommentsCount.value)
  )
  const actualCommentsCount = computed<number>(
    () => (loader.allComments.value?.length ?? 0) - voteCommentsCount.value
  )
  const hasUserComments = computed<boolean>(() => {
    const lc = props.post.lastComment
    // Комментарий может состоять из одних картинок.
    return !!lc && (!!lc.message || !!lc.images?.length) && (props.post.comments || 0) > 0
  })
  /** Есть комментарии сверх показанного в превью (последнего). */
  const moreThanPreview = computed<boolean>(
    () => totalCommentsCount.value > (hasUserComments.value ? COMMENTS_ALREADY_SHOWN : 0)
  )
  /** «Показать все» — только когда комментариев больше, чем откроет «Загрузить ещё»:
   *  иначе обе кнопки делают одно и то же. В счёт ноды входят и ответы — с запасом. */
  const moreThanFirstPage = computed<boolean>(
    () => totalCommentsCount.value > COMMENTS_ALREADY_SHOWN + COMMENTS_PAGE_SIZE
  )

  /** Раскрыть из превью: комментарий, который там был виден, остаётся первым. */
  function expandFromPreview(showAll: boolean): void {
    pinnedFirstId.value = hasUserComments.value ? (props.post.lastComment?.id ?? null) : null
    void loader.loadAllComments(showAll)
  }

  function changeSortOrder(value: unknown): void {
    pinnedFirstId.value = null
    sortEpoch.value++
    loader.setCommentsSortOrder(value)
  }

  return {
    postId,
    postAuthorAddress,
    currentUserAddress,
    isUserAuthenticated,
    currentUserStateData,
    composerDisableReason,
    commentSortOptions,
    loader,
    replies,
    visibleComments,
    remainingCommentsCount,
    hasMoreCommentsToShow,
    totalCommentsCount,
    actualCommentsCount,
    hasUserComments,
    moreThanPreview,
    moreThanFirstPage,
    expandFromPreview,
    changeSortOrder,
  }
}

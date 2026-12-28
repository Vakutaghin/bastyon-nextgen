import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import type { PendingKind } from '@/blockchain/core/transactions/broadcast-events'
import { usePendingTransactionsStore } from '@/stores/pending-transactions-store'
import { formatDateTimeFull } from '@/helpers/common/date-formatter'
import { userName } from '@/services/user-names'
import { useAuthStore } from '@/blockchain'
import {
  usePendingRatingsStore,
  useCommentsStore,
  usePostsStore,
  usePendingPostsStore,
} from '@/stores'
import { appToast } from '@/services/toast/app-toast'
import { resolvePostTitleFromPost } from '@/helpers/common/post-title-resolver'
import { buildCurrentUserAuthor } from '@/helpers/common/current-user-author'
import { usePostSchedule } from './use-post-schedule'
import type { PendingPost } from '@/stores/pending-posts-store'
type RatingPendingItem = {
  kind: 'rating'
  key: string
  shareId: string
  ratingValue: number
  postTitle?: string
}

type CommentPendingItem = {
  kind: 'comment'
  key: string
  postId: string
  message: string
  postTitle?: string
}

type PostPendingItem = {
  kind: 'post'
  scheduledAt?: number
  key: string
  id: string
  title: string
  message: string
}

type TxPendingItem = {
  kind: 'tx'
  key: string
  txid: string
  txKind: PendingKind
  title: string
  amount?: number
  postId?: string
  address?: string
}

export type PendingHeaderItem =
  | RatingPendingItem
  | CommentPendingItem
  | PostPendingItem
  | TxPendingItem

export function usePendingEvents() {
  const { t } = useI18n()

  const authStore = useAuthStore()
  const pendingStore = usePendingRatingsStore()
  const commentsStore = useCommentsStore()
  const postsStore = usePostsStore()
  const pendingPostsStore = usePendingPostsStore()
  const pendingTxStore = usePendingTransactionsStore()
  const router = useRouter()

  // Остальные транзакции аккаунта (продвижение, переводы, правки, подписки…) и
  // блок для новых постов и комментариев — общий трекер; посты переживают
  // перезапуск. Шапка живёт всегда, так что часы гаснут сами, где бы человек ни был.
  commentsStore.init()
  watch(
    () => authStore.getUserAddress,
    (address) => {
      if (address) void pendingStore.init()
      pendingTxStore.init(address)
      pendingPostsStore.init(address)
    },
    { immediate: true }
  )

  // Исход своего поста — тостом: пометку в ленте профиля видно, только если она открыта.
  const postStates = computed(() => {
    const states = new Map<string, 'waiting' | 'confirmed' | 'failed'>()
    for (const p of pendingPostsStore.pendingByAddress[authStore.getUserAddress ?? ''] ?? []) {
      states.set(p.id, p.confirmedAt ? 'confirmed' : p.failed ? 'failed' : 'waiting')
    }
    return states
  })
  watch(postStates, (now, before) => {
    for (const [id, state] of now) {
      if (before.get(id) !== 'waiting' || state === 'waiting') continue
      const toProfile = () => {
        const address = authStore.getUserAddress
        if (address) go(`/${address}`)
      }
      if (state === 'confirmed') {
        appToast.success({ message: t('postMsg.txConfirmedToast'), onClick: toProfile })
      } else {
        appToast.error({ message: t('postMsg.txFailedToast'), onClick: toProfile })
      }
    }
  })

  // TTL-страховка. Раньше просроченные pending чистились только в ленте своего
  // профиля, поэтому «песочные часы» в шапке висели до перезагрузки, даже если
  // подтверждение потерялось (S19).
  const PENDING_SWEEP_MS = 60_000
  let pendingSweepTimer: ReturnType<typeof setInterval> | null = null

  const panel = ref<'pending' | 'scheduled' | null>(null)
  function togglePanel(id: 'pending' | 'scheduled', open: boolean) {
    if (open) panel.value = id
    else if (panel.value === id) panel.value = null
  }
  function sweepExpiredPending(): void {
    refreshSchedule()
    pendingPostsStore.cleanupExpired()
    commentsStore.cleanupExpired()
  }

  onMounted(() => {
    sweepExpiredPending()
    document.addEventListener('visibilitychange', refreshSchedule)
    pendingSweepTimer = setInterval(sweepExpiredPending, PENDING_SWEEP_MS)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', refreshSchedule)
    if (pendingSweepTimer) {
      clearInterval(pendingSweepTimer)
      pendingSweepTimer = null
    }
  })

  // Открыли часы — свежий статус транзакций у ноды, не дожидаясь опроса.
  watch(panel, (id) => {
    if (!id) return
    refreshSchedule()
    if (id === 'pending') void pendingTxStore.checkWithNode()
  })

  // Превью pending-поста в модалке (как будто уже опубликован, с пометкой).
  const previewOpen = ref(false)
  const previewPost = ref<PendingPost | null>(null)
  // Пост подтвердился, пока модалка открыта: previewPost держит ссылку на объект,
  // снятие из стора его не обнуляет — следим сами и меняем пометку на «опубликован».
  const previewConfirmed = ref(false)
  watch(
    () => pendingPostsStore.allPending.map((p) => p.id).join(','),
    () => {
      const id = previewPost.value?.id
      if (!previewOpen.value || !id || pendingPostsStore.allPending.some((p) => p.id === id)) return
      // Ушёл из ожидания: в блоке (или лента его уже отдала) — «опубликован»;
      // не попал в блок — превью закрываем, пометка на карточке в профиле.
      if (pendingPostsStore.findTx(id)?.failed) previewOpen.value = false
      else previewConfirmed.value = true
    }
  )

  const isAuthenticated = computed(() => authStore.isUserAuthenticated)
  const myPosts = computed(() =>
    pendingPostsStore.allPending.filter((p) => p.address === authStore.getUserAddress)
  )
  const { groups, refreshSchedule } = usePostSchedule(myPosts)
  const scheduledCount = computed(() => groups.value.scheduled.length)
  const scheduledItems = computed(() =>
    groups.value.scheduled.map((p) => postItem(p, p.scheduledAt))
  )
  const previewScheduled = computed(() =>
    groups.value.scheduled.some((p) => p.id === previewPost.value?.id)
  )
  watch(scheduledCount, (count) => {
    if (!count) togglePanel('scheduled', false)
  })
  const myComments = computed(() =>
    commentsStore.allPending.filter((c) => c.address === authStore.getUserAddress)
  )
  const pendingCount = computed(
    () =>
      pendingStore.count +
      myComments.value.length +
      groups.value.waiting.length +
      pendingTxStore.count
  )

  /** Автор превью — сам пользователь (pending-пост всегда его). */
  const myAuthor = computed(() =>
    buildCurrentUserAuthor(authStore.getUserProfile, authStore.getUserAddress)
  )

  function postItem(p: PendingPost, scheduledAt?: number): PostPendingItem {
    return {
      kind: 'post',
      scheduledAt,
      key: `post:${p.id}`,
      id: p.id,
      title: p.caption,
      message: p.message,
    }
  }

  const pendingItems = computed<PendingHeaderItem[]>(() => {
    const items: PendingHeaderItem[] = []

    for (const k of pendingStore.items.keys()) {
      const item = pendingStore.getPendingItem(k)
      if (item) {
        items.push({
          kind: 'rating',
          key: `rating:${item.shareId}`,
          shareId: item.shareId,
          ratingValue: item.ratingValue,
          postTitle: item.postTitle,
        })
      }
    }

    for (const c of myComments.value) {
      let title = c.postTitle
      if (!title) {
        const post = postsStore.getPostByShareId(c.postId)
        title = resolvePostTitleFromPost(post).title || undefined
      }
      items.push({
        kind: 'comment',
        key: `comment:${c.id}`,
        postId: c.postId,
        message: c.message,
        postTitle: title,
      })
    }

    for (const p of groups.value.waiting) items.push(postItem(p))

    for (const tx of pendingTxStore.listed) {
      items.push({
        kind: 'tx',
        key: `tx:${tx.txid}`,
        txid: tx.txid,
        txKind: tx.kind,
        title: txTitle(tx),
        amount: tx.amount,
        postId: tx.postId,
        address: tx.address,
      })
    }

    return items
  })

  /** Подпись транзакции: готовая, заголовок поста или имя человека. */
  function txTitle(tx: { title?: string; postId?: string; address?: string }): string {
    if (tx.title) return tx.title
    if (tx.postId) {
      // Пост не в кэше — строки нет: «Без названия» соврало бы.
      const post = postsStore.getPostByShareId(tx.postId)
      if (post) return resolvePostTitleFromPost(post).title || t('header.untitled')
    }
    return tx.address ? userName(tx.address) : ''
  }

  function go(path: string): void {
    panel.value = null
    void router.push(path)
  }

  function statusLabel(item: PendingHeaderItem): string {
    if (item.kind === 'post' && item.scheduledAt) {
      return t('postMsg.txScheduled', {
        date: formatDateTimeFull(Math.floor(item.scheduledAt / 1000)),
      })
    }
    return t('header.awaitingConfirmation')
  }

  function kindLabel(item: PendingHeaderItem): string {
    if (item.kind === 'rating') return t('header.postRating')
    if (item.kind === 'post') return t('header.post')
    if (item.kind === 'tx') return t(`header.pendingKinds.${item.txKind}`)
    return t('header.comment')
  }

  /** Нормализуем пробелы; обрезку по строкам делает CSS (line-clamp: 2). */
  function cleanText(msg?: string): string {
    return (msg || '').replace(/\s+/g, ' ').trim()
  }

  /** Открыть модалку-превью для конкретного pending-поста по его id (txid). */
  function openPreview(id: string): void {
    const post = myPosts.value.find((p) => p.id === id)
    if (!post) return
    previewPost.value = post
    previewConfirmed.value = false
    previewOpen.value = true
    panel.value = null
  }

  watch(
    () => authStore.getUserAddress,
    () => {
      panel.value = null
      previewOpen.value = false
      previewPost.value = null
    },
    { flush: 'sync' }
  )
  return {
    panel,
    togglePanel,
    scheduledItems,
    scheduledCount,
    isAuthenticated,
    pendingCount,
    pendingItems,
    previewOpen,
    previewPost,
    previewConfirmed,
    previewScheduled,
    myAuthor,
    openPreview,
    go,
    kindLabel,
    statusLabel,
    cleanText,
  }
}

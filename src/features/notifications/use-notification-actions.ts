import { computed, ref, watch, onScopeDispose } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificationsStore } from '@/stores/notifications-store'
import type { NotificationItem } from '@/stores/notifications-store'
import { openNotification, type NotificationDestinations } from './open-notification'
import type { CommentConfirm } from '@/features/posts/comments/types'
import { useAuthStore } from '@/blockchain'
import type { UserState } from '@/types/rpc-responses/user-state'
import {
  useCommentVoting,
  type VotableComment,
} from '@/features/posts/comments/composables/use-comment-voting'

export function useNotificationActions(
  visible: () => boolean,
  close: () => void,
  destinations?: NotificationDestinations,
  confirm?: CommentConfirm
) {
  const router = useRouter()
  const notificationsStore = useNotificationsStore()
  const authStore = useAuthStore()
  const voting = useCommentVoting({
    confirm,
    isUserAuthenticated: computed<boolean>(() => authStore.isUserAuthenticated),
    currentUserStateData: computed<UserState | null>(
      () => (authStore.getUserProfile as UserState | null) ?? null
    ),
    currentUserAddress: computed<string>(() => authStore.getUserAddress ?? ''),
  })

  /** Комментарий, который можно оценить: нода его отдала, он не удалён и не ваш. */
  function votableComment(item: NotificationItem): VotableComment | undefined {
    const score = notificationsStore.commentScores[item.id]
    if (!score || score.deleted || score.address === authStore.getUserAddress) return undefined
    return score
  }

  function vote(item: NotificationItem, value: 1 | -1): void {
    const comment = votableComment(item)
    if (!comment) return
    void (value > 0 ? voting.onCommentScoreUp(comment) : voting.onCommentScoreDown(comment))
  }

  const openingId = ref<string | null>(null)
  let sequence = 0
  function cancel() {
    sequence++
    openingId.value = null
  }
  watch(visible, cancel, { flush: 'sync' })
  onScopeDispose(cancel)
  async function openItem(item: NotificationItem, reply = false) {
    if (openingId.value || !visible()) return
    const run = ++sequence
    const { session } = notificationsStore
    const address = authStore.getUserAddress
    const current = () =>
      visible() &&
      sequence === run &&
      session === notificationsStore.session &&
      authStore.getUserAddress === address
    openingId.value = item.id
    try {
      await openNotification(item, { router, reply, onLeave: close, destinations, current })
    } finally {
      if (sequence === run) openingId.value = null
    }
  }
  function openActor(item: NotificationItem) {
    const address = item.mesType === 'win' ? undefined : (item.from ?? item.fromSnapshot?.address)
    if (!address) return void openItem(item)
    close()
    void router.push('/' + address)
  }
  return { openingId, openItem, openActor, voting, votableComment, vote }
}

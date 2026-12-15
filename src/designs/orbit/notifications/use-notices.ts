import { onScopeDispose, shallowRef, provide, inject, type InjectionKey } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { isTxid } from '@/helpers/content/txid'
import { useNotificationsStore, type NotificationItem } from '@/stores/notifications-store'
import { notificationCategory } from '@/stores/notification-categories'
import { notificationTarget } from '@/stores/notification-target'
import { useNotificationDetails } from '@/features/notifications/use-notification-details'
import { useNotificationActions } from '@/features/notifications/use-notification-actions'
import { HIDE_LABELS } from '@/features/notifications/use-notification-list'
import type { CommentConfirmation } from '@/features/posts/comments/types'
import { useViewport } from '@/composables/use-viewport'
import { COMMENT_PREVIEW_LIMIT } from '@/features/notifications/notification-formatter'
import { useCenter } from './use-center'

function createNotices() {
  const router = useRouter()
  const { t } = useI18n()
  const { visible, close, destinations } = useCenter()
  const { shell } = useViewport()
  const store = useNotificationsStore()
  const question = shallowRef<CommentConfirmation>()
  function settle(ok = false) {
    const request = question.value
    question.value = undefined
    if (ok) void request?.onOk()
    else request?.onCancel?.()
  }
  onScopeDispose(() => settle())
  const actions = useNotificationActions(
    () => visible.value,
    close,
    destinations,
    (request) => {
      question.value = request
    }
  )
  function canOpen(item: NotificationItem) {
    return notificationTarget(item, store.getEnrichment(item).comment).kind !== 'none'
  }
  function menu(item: NotificationItem) {
    const category = notificationCategory(item)
    const entries = []
    if (canOpen(item)) entries.push({ id: 'open', label: t('header.open') })
    if (isTxid(item.id)) entries.push({ id: 'chain', label: t('chainInfo.action') })
    entries.push({ id: 'hide', label: t('header.hideNotification') })
    if (category) entries.push({ id: 'group', label: t(HIDE_LABELS[category]) })
    return entries
  }
  function select(item: NotificationItem, id: string) {
    if (id === 'open') return void actions.openItem(item)
    if (id === 'hide') return void store.hideNotification(item.id)
    if (id === 'group') {
      const category = notificationCategory(item)
      if (category)
        void store.hideAllNotifications(
          store.list.filter((n) => notificationCategory(n) === category).map((n) => n.id)
        )
    }
    if (id === 'chain' && isTxid(item.id)) {
      close()
      void router.push({ name: 'explorer-tx', params: { txid: item.id } })
    }
  }
  return {
    ...useNotificationDetails(() => (shell.value === 'compact' ? 80 : COMMENT_PREVIEW_LIMIT)),
    ...actions,
    question,
    settle,
    menu,
    select,
    canOpen,
    store,
  }
}
const key: InjectionKey<ReturnType<typeof createNotices>> = Symbol('notices')
export function provideNotices() {
  const notices = createNotices()
  provide(key, notices)
  return notices
}
export function useNotices() {
  return inject(key)!
}

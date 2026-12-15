import { inject, provide, type InjectionKey, onScopeDispose, shallowRef, watch } from 'vue'
import { getActivePinia } from 'pinia'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/blockchain'
import { useNotificationPanel } from '@/features/notifications/use-notification-panel'
import { usePendingEvents } from '@/features/notifications/use-pending-events'
import { startNotifications } from '@/features/notifications/start-notifications'
import {
  openNotification,
  type NotificationDestinations,
  type NotificationPost,
} from '@/features/notifications/open-notification'

const key: InjectionKey<ReturnType<typeof provideNotifications>> = Symbol('notifications')

export function provideNotifications() {
  const route = useRoute()
  const router = useRouter()
  const auth = useAuthStore()
  const pending = usePendingEvents()
  const panel = useNotificationPanel()
  const post = shallowRef<NotificationPost>()
  const destinations: NotificationDestinations = {
    post(target) {
      post.value = target
    },
    account(target) {
      if (target === 'wallet') void router.push({ name: 'wallets' })
      else void router.push({ name: 'paid-subscriptions', query: { tab: 'subscribers' } })
    },
  }
  function close() {
    panel.onOpenChange(false)
    pending.previewOpen.value = false
    pending.visible.value = false
    post.value = undefined
  }
  watch(() => route.fullPath, close)
  watch(
    () => auth.getUserAddress,
    () => {
      post.value = undefined
    },
    { flush: 'sync' }
  )

  const pinia = getActivePinia()!
  onScopeDispose(
    startNotifications(pinia, (item, current) => {
      void openNotification(item, { router, destinations, current, onLeave: close })
    })
  )
  const center = { ...panel, pending, post, destinations, close }
  provide(key, center)
  return center
}
export function useCenter() {
  return inject(key)!
}

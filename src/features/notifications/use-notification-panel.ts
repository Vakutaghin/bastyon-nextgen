import { computed, ref, watch } from 'vue'
import { useNotificationsStore } from '@/stores/notifications-store'
import { useAuthStore } from '@/blockchain'

export function useNotificationPanel() {
  const authStore = useAuthStore()
  const notificationsStore = useNotificationsStore()
  const address = computed(() => authStore.isUserAuthenticated && authStore.getUserAddress)
  const isAuthenticated = computed(() => !!address.value)
  const visible = ref(false)
  const unreadCount = computed(() => (isAuthenticated.value ? notificationsStore.unreadCount : 0))
  // При смене аккаунта старое окно не сдвигает позицию чтения нового.
  watch(
    [address, () => notificationsStore.session],
    () => {
      visible.value = false
    },
    { flush: 'sync' }
  )
  function onOpenChange(open: boolean) {
    if (open === visible.value || !address.value) return
    visible.value = open
    if (!open) {
      void notificationsStore.persistReadPointer()
      return
    }
    if (
      !notificationsStore.loading &&
      (!notificationsStore.list.length || notificationsStore.failed)
    )
      void notificationsStore.init({ forceRefresh: notificationsStore.inited })
  }
  return { isAuthenticated, visible, unreadCount, onOpenChange }
}

import type { Pinia } from 'pinia'
import { watch } from 'vue'
import { Capacitor } from '@capacitor/core'
import { useNotificationSettingsStore, useNotificationsStore } from '@/stores'
import { isOfflineNow } from '@nextgen/pocketnet/network'
import { onNetworkBack } from '@/helpers/api/reachability'
import { isMobileAppInBackground, onAppForeground } from '@/helpers/common/app-foreground'
import { wsService } from '@/blockchain/ws/ws-service'
import { useAuthStore } from '@/blockchain'
import { showToastsForNewNotifications } from '@/features/notifications/notification-toasts'
import type { NotificationItem } from '@/stores/notifications-store'
import { toasts, closeToast } from '@/services/toast/toast-store'
import { notifyNewNotifications } from '@/composables/use-browser-notifications'

// Один опрос на документ, независимо от числа страниц и видимости колокольчика.
export function startNotifications(
  pinia: Pinia,
  navigate: (item: NotificationItem, current: () => boolean) => void
) {
  const authStore = useAuthStore(pinia)
  const notificationsStore = useNotificationsStore(pinia)
  let stopped = false
  const eventIds = new Set<string>()
  function clearEvents() {
    for (const toast of [...toasts]) if (eventIds.has(toast.key)) closeToast(toast.key)
    eventIds.clear()
  }
  notificationsStore.setOnNewNotifications((items) => {
    const { session, initedForAddress } = notificationsStore
    const current = () =>
      !stopped &&
      authStore.isUserAuthenticated &&
      authStore.getUserAddress === initedForAddress &&
      notificationsStore.session === session
    const open = (item: NotificationItem) => {
      if (current()) navigate(item, current)
    }
    // Храним ключи только до следующей пачки или смены аккаунта.
    for (const id of eventIds) if (!toasts.some((toast) => toast.key === id)) eventIds.delete(id)
    for (const item of items) eventIds.add(item.id)
    void showToastsForNewNotifications(pinia, items, open, current)
    notifyNewNotifications(items, open)
  })
  const NOTIFICATIONS_POLL_INTERVAL_MS = 30 * 1000
  let notificationsPollTimerId: ReturnType<typeof setInterval> | null = null

  // Ключ — адрес, а не флаг авторизации: при смене аккаунта флаг не меняется,
  // и уведомления раньше оставались от прежнего пользователя (X9/S14).
  // При выходе сразу останавливаем опрос и отбрасываем запоздавшие ответы.
  const stop = watch(
    () => (authStore.isUserAuthenticated ? authStore.getUserAddress : null),
    (address) => {
      clearEvents()
      if (notificationsPollTimerId != null) {
        clearInterval(notificationsPollTimerId)
        notificationsPollTimerId = null
      }
      if (!address && notificationsStore.initedForAddress) notificationsStore.reset()
      if (address) {
        useNotificationSettingsStore(pinia).load()
        notificationsStore.init()
        notificationsPollTimerId = setInterval(() => {
          // Без сети не опрашиваем: вернётся — обновим сразу (ниже, на «online»).
          if (isOfflineNow()) return
          // Свёрнутое мобильное приложение уведомлений из опроса не показывает
          // (только тосты на экране), а играя звук, живёт в фоне часами —
          // спросим при возвращении (ниже).
          if (isMobileAppInBackground()) return
          notificationsStore.init({ forceRefresh: true })
        }, NOTIFICATIONS_POLL_INTERVAL_MS)
      }
    },
    { immediate: true }
  )
  // Сеть вернулась или прокси снова отвечают («сеть есть, интернета нет»).
  const offSubscription = wsService.on('registered', (event) => {
    if (
      authStore.isUserAuthenticated &&
      event.addr === authStore.getUserAddress &&
      !isOfflineNow()
    ) {
      void notificationsStore.init({ forceRefresh: true })
    }
  })
  const offNetwork = onNetworkBack(() => {
    if (authStore.isUserAuthenticated) void notificationsStore.init({ forceRefresh: true })
  })
  const offForeground = onAppForeground((awayMs) => {
    // Только мобильное: на компьютере и в браузере опрос в фоне не стоял.
    if (!Capacitor.isNativePlatform() || awayMs < NOTIFICATIONS_POLL_INTERVAL_MS) return
    if (authStore.isUserAuthenticated && !isOfflineNow()) {
      void notificationsStore.init({ forceRefresh: true })
    }
  })

  return () => {
    stopped = true
    clearEvents()
    stop()
    offNetwork()
    offSubscription()
    offForeground()
    if (notificationsPollTimerId != null) clearInterval(notificationsPollTimerId)
    notificationsStore.setOnNewNotifications(null)
  }
}

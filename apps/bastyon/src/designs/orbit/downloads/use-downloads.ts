import { defineAsyncComponent, inject, provide, watch, type InjectionKey } from 'vue'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { useDownloadCenter } from '@/features/media/offline/use-download-center'

const key: InjectionKey<ReturnType<typeof useDownloadCenter>> = Symbol('downloads')
const player = () => import('./offline-player.vue')

/** Подписка на завершение загрузки переживает переходы между страницами. */
export function provideDownloads() {
  const center = useDownloadCenter()
  provide(key, center)
  const auth = useAuthStore()
  watch(
    () => auth.isUserAuthenticated,
    (signedIn) => {
      if (signedIn) void center.store.hydrate()
    },
    { immediate: true }
  )
  // К моменту отключения сети код вкладки и проигрывателя уже должен быть на устройстве.
  watch(
    () => center.visible.value,
    (visible) => {
      if (!visible) return
      void Promise.allSettled([player(), import('../catalog/catalog-page.vue')])
    },
    { immediate: true }
  )
  return { store: center.store, OfflinePlayer: defineAsyncComponent(player) }
}

export function useDownloads() {
  return inject(key, null)
}

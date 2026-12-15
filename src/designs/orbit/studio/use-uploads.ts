import { computed, watch } from 'vue'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { useVideoUploadsStore } from '@/stores/video-uploads-store'
export function useUploads(standalone?: boolean) {
  const store = useVideoUploadsStore()
  const auth = useAuthStore()
  const owner = computed(() => (auth.isUserAuthenticated ? auth.getUserAddress : null))
  // В витрине нет запуска общей процедуры переключения аккаунтов.
  watch(
    owner,
    (address) => {
      if (!standalone) return
      store.dialogOpen = false
      store.attach(address)
    },
    { flush: 'sync', immediate: true }
  )
  return { store, owner }
}

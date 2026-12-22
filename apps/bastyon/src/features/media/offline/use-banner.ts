import { useI18n } from 'vue-i18n'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import { computed } from 'vue'
import { useOnline } from '@/composables/use-online'
import { useAuthStore } from '@/blockchain/store/auth-store'
export function useBanner(props: { kind?: 'video' | 'audio' }) {
  const { t } = useI18n()
  const online = useOnline()
  const auth = useAuthStore()
  const store = useOfflineVideosStore()

  const visible = computed(() => !online.value)
  const downloads = computed(() => auth.isUserAuthenticated && store.available)
  const to = computed(() => (props.kind ? '/' + props.kind + '/downloads' : store.downloadsPath))

  return { t, visible, downloads, to }
}

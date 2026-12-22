import { onScopeDispose, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { userErrorText } from '@/helpers/common/user-error'
import { useAppsStore } from '@/mini-apps/store/apps-store'

export function useSideloadModal(props: { open: boolean }, emit: (event: 'close') => void) {
  const { t } = useI18n()
  const router = useRouter()
  const appsStore = useAppsStore()

  const scope = ref('')
  const displayName = ref('')
  const loading = ref(false)
  let active = true
  onScopeDispose(() => {
    active = false
  })
  const error = ref('')

  watch(
    () => props.open,
    (isOpen) => {
      if (isOpen) {
        scope.value = ''
        displayName.value = ''
        error.value = ''
        loading.value = false
      }
    }
  )

  async function load(): Promise<void> {
    const s = scope.value.trim()
    if (!s || loading.value) return
    loading.value = true
    error.value = ''
    try {
      const app = await appsStore.addLocal(s, displayName.value.trim() || undefined)
      if (!active || !props.open) return
      emit('close')
      void router.push(`/app/${encodeURIComponent(app.manifest.id)}`)
    } catch (e) {
      error.value = userErrorText(e, t('miniapps.sideloadFailed'))
    } finally {
      loading.value = false
    }
  }
  return { t, scope, displayName, loading, error, load }
}

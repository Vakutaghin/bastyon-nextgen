import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { bootMiniApps } from '@/mini-apps/core/use-mini-app-bridge'
import { useAppsStore } from '@/mini-apps/store/apps-store'
import { ensureAppAvailable } from '@/mini-apps/store/app-restore'
import { useTorMedia } from '@/composables/use-tor-media'
import { useDocumentTitle } from '@/composables/use-document-title'

export function useMiniAppPage() {
  const route = useRoute()
  const router = useRouter()
  const { t } = useI18n()
  const appsStore = useAppsStore()

  const appId = computed(() => {
    const raw = Array.isArray(route.params.appId)
      ? (route.params.appId[0] ?? '')
      : (route.params.appId as string)
    // Vue Router уже декодировал сегмент пути.
    return raw
  })

  const innerPath = computed(() => {
    const raw = route.params.innerPath
    if (Array.isArray(raw)) return raw.join('/')
    return (raw as string | undefined) ?? ''
  })

  useDocumentTitle(
    () => appsStore.byId(appId.value)?.manifest?.name ?? t('miniapps.appFallbackName')
  )

  const ready = ref(false)
  const resolving = ref(true)
  const { mediaBlocked } = useTorMedia()
  onMounted(async () => {
    try {
      await bootMiniApps(router)
      ready.value = true
    } catch {
      resolving.value = false
    }
  })
  watch(
    [ready, appId, () => route.query.from, mediaBlocked],
    async ([started, id, from, blocked], _, onCleanup) => {
      if (!started) return
      let active = true
      onCleanup(() => {
        active = false
      })
      resolving.value = true
      try {
        if (from === 'shelf' && blocked) return
        await ensureAppAvailable(id, { fromShelf: from === 'shelf', active: () => active })
      } catch {
        // Если нода недоступна, оставляем экран с возможностью выхода.
      } finally {
        if (active) resolving.value = false
      }
    },
    { immediate: true }
  )
  return { t, appsStore, appId, innerPath, resolving }
}

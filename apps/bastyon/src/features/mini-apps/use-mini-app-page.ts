import { canonicalMarket } from '@/mini-apps/store/permissions-store'
import { barteron, marketPath } from '@nextgen/barteron/identity'
import { isMarketPreview } from '@/mini-apps/registry/barteron'
import { useMiniAppShell } from './use-mini-app-shell'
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

  // Recovery is local to this visit. Never persist it or take it from a link.
  const web = ref(false)
  watch(appId, () => {
    web.value = false
  })
  const innerPath = computed(() => {
    if (appId.value === barteron.id) return marketPath(route.fullPath).slice(1)
    const raw = route.params.innerPath
    if (Array.isArray(raw)) return raw.join('/')
    return (raw as string | undefined) ?? ''
  })

  useDocumentTitle(
    () => appsStore.byId(appId.value)?.manifest?.name ?? t('miniapps.appFallbackName')
  )

  const { mediaBlocked } = useTorMedia()
  const market = computed(() => isMarketPreview(appId.value))
  const invalidMarket = computed(() => {
    const app = appsStore.byId(appId.value)
    return market.value && (!app || !canonicalMarket(app))
  })
  const embedded = computed(
    () => market.value && !invalidMarket.value && !mediaBlocked.value && !web.value
  )
  function openWeb() {
    if (embedded.value) web.value = true
  }
  const ready = ref(false)
  const resolving = ref(true)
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
      if (id === barteron.id && embedded.value) {
        resolving.value = false
        if (from === 'shelf') {
          const query = { ...route.query }
          delete query.from
          await router.replace({ path: route.path, query, hash: route.hash })
        }
        return
      }
      resolving.value = true
      try {
        if (blocked) return
        await ensureAppAvailable(id, { fromShelf: from === 'shelf', active: () => active })
      } catch {
        // Если нода недоступна, оставляем экран с возможностью выхода.
      } finally {
        if (active) resolving.value = false
      }
    },
    { immediate: true }
  )
  return {
    t,
    appsStore,
    appId,
    innerPath,
    // Rechecking a running iframe (e.g. Tor switched on) must not release
    // its catalog session. Only initial bootstrap has no renderer yet.
    initializing: computed(() => !ready.value && resolving.value),
    resolving,
    embedded,
    invalidMarket,
    openWeb,
    ...useMiniAppShell(appId, embedded),
  }
}

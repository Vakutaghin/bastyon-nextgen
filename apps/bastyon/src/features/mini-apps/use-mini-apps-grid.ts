import { marketplaceCard, visibleRemote } from '@/mini-apps/catalog/resolve-visible-apps'
import { previewBarteron } from '@/mini-apps/registry/barteron'
import { useTemplateRef, computed, onMounted, ref } from 'vue'
import { bootMiniApps } from '@/mini-apps/core/use-mini-app-bridge'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { userErrorText } from '@/helpers/common/user-error'
import { dialogs } from '@/services/dialogs'
import { useAppsStore } from '@/mini-apps/store/apps-store'
import { useFavoriteMiniAppsStore } from '@/mini-apps/store/favorites-store'
import { useServicesShelfStore } from '@/mini-apps/store/shelf-store'
import { useRemoteApps } from './use-remote-apps'
import { useLoadMoreSentinel, type SentinelRef } from '@/composables/use-load-more-sentinel'
import type { RemoteAppEntry } from '@/mini-apps/registry/remote-registry'
import type { InstalledApp } from '@/mini-apps/types/app'
import { getBuiltInIconUrl } from '@/mini-apps/registry/built-in'

export function useMiniAppsGrid() {
  const router = useRouter()
  const { t, locale } = useI18n()
  const appsStore = useAppsStore()
  const favStore = useFavoriteMiniAppsStore()
  const shelfStore = useServicesShelfStore()
  const sideloadOpen = ref(false)

  onMounted(() => {
    void bootMiniApps(router).catch(() => {
      /* Страница приложения повторит запуск. */
    })
    void favStore.init()
    void shelfStore.load()
  })

  const persistedIds = computed(() => new Set(appsStore.forGrid.map((a) => a.manifest.id)))

  const {
    search,
    refresh,
    items: remoteItems,
    hasMore,
    isLoading,
    isLoadingMore,
    loadMoreFailed,
    error,
    loadMore,
    activeCategory,
    availableCategories,
    toggleCategory,
  } = useRemoteApps({
    isHidden: (entry) => !visibleRemote(entry) || persistedIds.value.has(entry.id),
  })

  const loadMoreSentinel = useTemplateRef<SentinelRef['value']>('loadMoreSentinel')
  useLoadMoreSentinel(loadMoreSentinel, () => void loadMore())

  const matchesSearch = (...texts: string[]): boolean => {
    if (!search.value) return true
    const q = search.value.toLowerCase()
    return texts.some((text) => text.toLowerCase().includes(q))
  }

  function localDescription(app: InstalledApp): string {
    const lang = String(locale.value).slice(0, 2)
    return app.manifest.descriptions[lang] || app.manifest.description || ''
  }

  /** Загруженные самим пользователем. Разделов у них нет: видны, пока раздел не выбран. */
  const filteredLocal = computed(() =>
    appsStore.forGrid.filter(
      (app) =>
        app.source === 'local' &&
        visibleRemote({
          id: app.manifest.id,
          scope: app.scope,
          name: app.manifest.name,
          publicId: app.publicId,
        }) &&
        !activeCategory.value &&
        matchesSearch(app.manifest.name, localDescription(app))
    )
  )

  const filteredRemote = computed(() =>
    remoteItems.value.filter((e) => visibleRemote(e) && !persistedIds.value.has(e.id))
  )

  const builtIn = computed(() =>
    previewBarteron
      ? marketplaceCard(search.value, activeCategory.value, String(locale.value))
      : null
  )
  const nothingShown = computed(
    () =>
      !builtIn.value &&
      !error.value &&
      !isLoading.value &&
      !loadMoreFailed.value &&
      filteredRemote.value.length === 0 &&
      filteredLocal.value.length === 0
  )

  const openInstalled = (appId: string) => {
    void router.push(`/app/${encodeURIComponent(appId)}`)
  }

  const openRemote = (entry: RemoteAppEntry) => {
    // null → запись отклонена как импресонатор built-in (P2-13), не открываем.
    const app = appsStore.installFromRemoteEntry(entry)
    if (!app) return
    void router.push(`/app/${encodeURIComponent(entry.id)}`)
  }

  const toggleFavInstalled = (app: InstalledApp) => {
    void favStore.toggle({
      id: app.manifest.id,
      name: app.manifest.name,
      publicId: app.publicId,
      scope: app.scope,
      icon: app.icon || getBuiltInIconUrl(app.scope),
    })
  }

  /**
   * Удаление сайдлоад-приложения (S51). Сносит локальный оверрайд, его
   * permissions и запись в избранном — иначе манифест чужого хоста
   * перечитывается при каждом старте.
   */
  const askRemove = (app: InstalledApp) => {
    dialogs.confirm({
      title: t('miniapps.deleteConfirmTitle', { name: app.manifest.name }),
      content: t('miniapps.deleteConfirmContent'),
      okText: t('miniapps.deleteApp'),
      cancelText: t('miniapps.cancel'),
      danger: true,
      centered: true,
      onOk: async () => {
        await appsStore.uninstall(app.manifest.id)
        await favStore.remove(app.manifest.id)
      },
    })
  }

  const toggleFavRemote = (entry: RemoteAppEntry) => {
    void favStore.toggle({
      id: entry.id,
      name: entry.name,
      publicId: entry.publicId,
      scope: entry.scope,
      icon: entry.icon ?? getBuiltInIconUrl(entry.scope),
    })
  }
  return {
    builtIn,
    refresh,
    userErrorText,
    t,
    favStore,
    shelfStore,
    sideloadOpen,
    search,
    hasMore,
    isLoading,
    isLoadingMore,
    loadMoreFailed,
    error,
    loadMore,
    activeCategory,
    availableCategories,
    toggleCategory,
    localDescription,
    filteredLocal,
    filteredRemote,
    nothingShown,
    openInstalled,
    openRemote,
    toggleFavInstalled,
    askRemove,
    toggleFavRemote,
  }
}

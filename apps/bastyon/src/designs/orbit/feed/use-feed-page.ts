import { useVersionBadge } from '@/composables/use-version-badge'
import { usePinnedApps } from '@/features/mini-apps/use-pinned-apps'
import { useNetworkControls } from '../settings/use-network-controls'
import { useAppLockStore } from '@/stores/app-lock-store'
import { formatHeaderBalance } from '@/helpers/common/pkoin-formatter'
import { useMessengerStore } from '@/features/messenger/store'
import { useViewport } from '@/composables/use-viewport'
import { useModalStore } from '@/stores/modal-store'
import { useCenter } from '../notifications/use-center'
import { useSession } from '../auth/use-session'
import { fullClientKey } from '../layout/use-shell'
import { computed, inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useTorStore } from '@/stores/tor-store'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { miniAppImage } from '@/mini-apps/catalog/mini-app-image'
import { useTheme } from '@/composables/use-theme'
import { usePageWidth } from '@/composables/use-page-width'
import { useAuthStore } from '@/blockchain'
import { useHeaderLayout } from '@/features/navigation/use-header-layout'
import { FEED_MODES, SECTION_PATHS, MENU_ITEM_PATHS } from '@/features/navigation/destinations'
import { useFiltersStore } from '@/stores/filters-store'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { useUIStore } from '@/stores/ui-store'
import type { SidebarBlockId, MenuItemId } from '@/stores/header-layout'
import type { ShellState, Command } from '../layout/navigation'

const guestModes = ['feed', 'articles', 'discussed'] as const

const detailPages: Partial<Record<string, { title: string; active?: Command }>> = {
  mesh: { title: 'mesh.title', active: 'mesh' },
  help: { title: 'routes.help', active: 'help' },
  miniapps: { title: 'miniapps.pageTitle', active: 'miniApps' },
  settings: { title: 'settings.title', active: 'settings' },
  explorer: { title: 'routes.explorer', active: 'explorer' },
  'explorer-block': { title: 'routes.explorer-block', active: 'explorer' },
  'explorer-address': { title: 'routes.explorer-address', active: 'explorer' },
  'explorer-stats': { title: 'routes.explorer-stats', active: 'explorer' },
  'explorer-network': { title: 'routes.explorer-network', active: 'explorer' },
  'explorer-wallets': { title: 'routes.explorer-wallets', active: 'explorer' },
  'explorer-tx': { title: 'routes.explorer-tx', active: 'explorer' },
  monetization: { title: 'monetization.title', active: 'wallets' },
  'paid-subscriptions': { title: 'paidSubscriptions.title', active: 'paidSubscriptions' },
  wallets: { title: 'wallet.title', active: 'wallets' },
  limits: { title: 'limits.title', active: 'limits' },
  'my-files': { title: 'myFiles.title', active: 'myFiles' },
  'my-videos': { title: 'misc.myVideos', active: 'mediaStudio' },
  'my-collections': { title: 'shelf.title', active: 'collections' },
  collection: { title: 'routes.collection', active: 'collections' },
  library: { title: 'routes.library', active: 'collections' },
  video: { title: 'videoSection.title', active: 'video' },
  audio: { title: 'audioSection.title', active: 'audio' },
  'top-accounts': { title: 'topAccounts.title', active: 'topAccounts' },
  search: { title: 'search.title', active: 'search' },
  compose: { title: 'postComposer.title' },
  profile: { title: 'profile.title' },
}

export function useFeedPage(detail = false) {
  const session = useSession()
  const fullClient = inject(fullClientKey, false)
  const badge = useVersionBadge()
  const pins = usePinnedApps()
  const network = useNetworkControls()
  const appLock = useAppLockStore()
  const center = useCenter()
  const messenger = useMessengerStore()
  const { isMobileOrTablet } = useViewport()
  const modals = useModalStore()
  const auth = useAuthStore()
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const { isDark, setMode } = useTheme()
  const { width, toggle } = usePageWidth()
  const { sidebarItems, sidebarBlocks, headerItems, menuItems } = useHeaderLayout()
  const filters = useFiltersStore()
  const ui = useUIStore()
  const relations = useUserRelationsStore()
  watch(
    () => auth.isUserAuthenticated && auth.getUserAddress,
    (address) => {
      if (!fullClient && address) void relations.init()
    },
    { immediate: true }
  )
  const dialog = ref<SidebarBlockId>()
  const modes = computed(() =>
    auth.isUserAuthenticated ? ([...guestModes, 'subscriptions', 'favorites'] as const) : guestModes
  )
  const current = computed(
    () => modes.value.find((id) => FEED_MODES[id] === route.query.feedMode) ?? 'feed'
  )
  watch(
    current,
    (id) => {
      if (!detail) filters.selectTab(filters.tabs.find((tab) => tab.key === id)!.id)
    },
    { immediate: true }
  )
  const tor = useTorStore()
  const { imageBlocked } = useTorMedia()
  const account = computed(() => {
    const address = auth.getUserAddress
    if (!auth.isUserAuthenticated || !address) return undefined
    const profile = auth.getUserProfile?.address === address ? auth.getUserProfile : null
    return {
      name: profile?.name || session?.pendingNickname.value || auth.getCachedAccountName || address,
      avatar: imageBlocked.value ? undefined : safeHttpImageUrl(profile?.i) || undefined,
      balance:
        profile?.balance != null ? formatHeaderBalance(profile.balance) + ' PKOIN' : undefined,
      lock: appLock.enabled && appLock.available(),
      sessionActions: !!session,
      unfinished: session?.registrationUnfinished.value,
      registering: session?.registrationPending.value,
    }
  })
  const state = computed<ShellState>(() => {
    const page = detailPages[String(route.name)]
    return {
      title: detail
        ? t(page?.title ?? 'routes.post')
        : t(filters.tabs.find((tab) => tab.key === current.value)!.labelKey),
      active: detail ? page?.active : current.value,
      width: width.value,
      version: badge.version,
      updateStatus: badge.status.value,
      checking: badge.checking.value,
      downloadLabel: badge.downloadLabel.value,
      dark: isDark.value,
      account: account.value,
      messenger: !!account.value,
      sidebar: sidebarItems.value.filter(
        (id) =>
          modes.value.some((key) => key === id) ||
          id in SECTION_PATHS ||
          (id === 'reportBug' && !!account.value)
      ),
      blocks: sidebarBlocks.value,
      badges: {
        messenger: account.value ? messenger.totalUnreadCount : 0,
        notifications: center.unreadCount.value,
        pending: center.pending.pendingCount.value,
        scheduled: center.pending.scheduledCount.value,
      },
      torRouteProblem: !!tor.routeProblem,
      header: headerItems.value.filter(
        (id) =>
          id === 'theme' ||
          id === 'pageWidth' ||
          id === 'services' ||
          id === 'tor' ||
          id === 'ipfs' ||
          (id === 'reportBug' && !!account.value) ||
          ((id === 'notifications' || id === 'messenger') && !!account.value)
      ),
      menu: menuItems.value.filter(
        (id) => id === 'profile' || id === 'reportBug' || id in MENU_ITEM_PATHS
      ),
      pinned: pins.items.value.map(({ id, name, icon }) => ({
        id,
        name,
        icon: miniAppImage(icon, imageBlocked.value) || undefined,
      })),
    }
  })
  const selected = computed(() =>
    filters.allCategories
      .filter(
        (c) =>
          filters.selectedCategories.includes(c.id) || filters.excludedCategories.includes(c.id)
      )
      .map((c) => ({
        id: c.id,
        label: c.labelKey ? t(c.labelKey) : c.name,
        excluded: filters.excludedCategories.includes(c.id),
      }))
  )
  const count = computed(() => selected.value.length + filters.selectedTags.length)
  const languages = computed(() => ui.contentLanguages.map((lang) => lang.toUpperCase()).join(', '))
  function command(id: Command) {
    if (id === 'update') return void badge.onCheck()
    if (id.startsWith('app:')) return pins.open(id.slice(4))
    if (id === 'help') return void router.push({ name: 'help' })
    if (id === 'mesh') return void router.push({ name: 'mesh' })
    if (id === 'services' || id === 'miniApps') return void router.push({ name: 'miniapps' })
    if (session) {
      if (id === 'switchAccount') {
        session.accountSwitcherOpen.value = true
        return
      }
      if (id === 'signout') {
        session.confirmSignOutOpen.value = true
        return
      }
      if (id === 'finishRegistration') return session.openRegisterModal()
      if (id === 'registrationStatus') return session.onAvatarClick()
    }
    if (id === 'lockApp') return appLock.lock()
    if (id === 'tor' || id === 'ipfs') {
      network.value = id
      return
    }
    if (id === 'reportBug' && account.value)
      return void import('@/features/messenger/open-support-chat').then((m) => m.openSupportChat())
    if (id === 'messenger' && account.value) {
      // С телефона чаты и так занимают весь экран. На десктопе разворачиваем
      // уже открытый виджет без сброса текущей переписки.
      if (!isMobileOrTablet.value) messenger.isFullScreen = true
      if (!messenger.isOpen) void messenger.openMessenger()
      return
    }
    if (id === 'notifications') return center.onOpenChange(true)
    if (id === 'pending' || id === 'scheduled') {
      center.pending.panel.value = id
      return
    }
    if (id === 'profile' && auth.getUserAddress)
      return void router.push({ name: 'profile', params: { userName: auth.getUserAddress } })
    if (id === 'paidSubscriptions' && account.value)
      return void router.push({ name: 'paid-subscriptions' })
    if (id === 'wallets' && (account.value || fullClient))
      return void router.push({ name: 'wallets' })
    if (id === 'settings') return void router.push({ name: 'settings' })
    if (id === 'explorer') return void router.push({ name: 'explorer' })
    if (id === 'limits') return void router.push({ name: 'limits' })
    if (id === 'myFiles') return void router.push({ name: 'my-files' })
    if (id === 'mediaStudio') return void router.push({ name: 'my-videos' })
    if (id === 'collections') return void router.push('/collections')
    if (id === 'video' || id === 'audio') return void router.push({ name: id })
    if (id === 'topAccounts') return void router.push({ name: 'top-accounts' })
    if (id === 'theme') return setMode(isDark.value ? 'light' : 'dark')
    if (id === 'pageWidth') return toggle()
    if (id === 'categories' || id === 'tags' || id === 'feedSettings') {
      dialog.value = id
      return
    }
    const mode = modes.value.find((key) => key === id)
    if (mode) {
      const feedMode = FEED_MODES[mode]
      void router.push({ path: '/', query: feedMode ? { feedMode } : {} })
      return
    }
    // Витрина использует hash-историю, основной клиент сохраняет переход внутри SPA.
    const path =
      SECTION_PATHS[id as keyof typeof SECTION_PATHS] ?? MENU_ITEM_PATHS[id as MenuItemId]
    if (path) {
      if (fullClient) void router.push(path)
      else window.location.assign(path)
    } else if (id === 'compose') {
      if (!account.value || isMobileOrTablet.value) void router.push({ name: 'compose' })
      else modals.openPostComposerModal()
    } else if (id === 'signIn' || id === 'register') {
      if (fullClient) modals.openAuthModal(id === 'signIn' ? 'login' : 'register')
      else window.location.assign('/')
    }
  }
  return { state, dialog, command, selected, count, languages }
}

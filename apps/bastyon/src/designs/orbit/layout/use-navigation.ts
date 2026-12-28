import { useViewport } from '@/composables/use-viewport'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { LayoutGrid, Minimize, ShieldAlert, Sun } from '@lucide/vue'
import { PHONE_HEADER_ITEMS } from '@/features/navigation/destinations'
import { actions, type ShellState, type Action } from './navigation'

export function useNavigation(state: () => ShellState, mobile: () => boolean) {
  const { t } = useI18n()
  const { canShowRightSidebar } = useViewport()
  function action(id: keyof typeof actions): Action {
    const [key, icon] = actions[id]
    const { dark, width, badges } = state()
    if (id === 'tor' && state().torRouteProblem) return { id, label: key, icon: ShieldAlert }
    if (id === 'theme')
      return {
        id,
        label: t(dark ? 'settings.general.themeLight' : 'settings.general.themeDark'),
        icon: dark ? Sun : icon,
      }
    if (id === 'pageWidth') return { id, label: t(key), icon: width === 'full' ? Minimize : icon }
    return { id, label: id === 'tor' || id === 'ipfs' ? key : t(key), icon, badge: badges?.[id] }
  }
  const groups = computed(() => {
    const s = state()
    const pins: Action[] = s.pinned.map((p) => ({
      id: `app:${p.id}`,
      label: p.name,
      image: p.icon,
      icon: LayoutGrid,
    }))
    return [s.sidebar.map(action), pins, s.blocks.map(action)].filter((group) => group.length)
  })
  const account = computed(() => {
    const { account, menu } = state()
    if (!account) return [action('signIn'), action('register'), action('settings')]
    const items = menu.map((id) => {
      const item = action(id)
      if (id === 'collections') item.label = t('accountMsg.menuCollections')
      return item
    })
    if (account.registering) items.unshift(action('registrationStatus'))
    if (account.unfinished) items.unshift(action('finishRegistration'))
    if (account.lock) items.push(action('lockApp'))
    if (account.sessionActions === false) return items
    return [...items, action('switchAccount'), action('signout')]
  })
  const header = computed(() => {
    const items = state()
      .header.filter((id) => {
        if (id === 'pageWidth' && !canShowRightSidebar.value) return false
        if (id === 'messenger' && (!state().messenger || !state().account)) return false
        return !mobile() || PHONE_HEADER_ITEMS.includes(id)
      })
      .map(action)
    if (state().account && state().badges?.pending) items.unshift(action('pending'))
    if (state().account && state().badges?.scheduled) items.unshift(action('scheduled'))
    return items
  })
  const shortcuts = computed(() => {
    const items = [
      action('feed'),
      action('search'),
      action('miniApps'),
      action('messenger'),
      action('wallets'),
    ]
    const keys = ['home', 'search', 'apps', 'messenger', 'wallet']
    return items
      .map((item, i) => ({ ...item, label: t('bottomNav.' + keys[i]) }))
      .filter((a) => a.id !== 'messenger' || state().messenger)
  })
  function accessible(item: Action) {
    if (item.id === 'pending' || item.id === 'scheduled')
      return item.label + ' (' + item.badge + ')'
    return item.badge ? t('a11y.withUnread', { name: item.label, n: item.badge }) : item.label
  }
  return { groups, account, header, shortcuts, accessible }
}

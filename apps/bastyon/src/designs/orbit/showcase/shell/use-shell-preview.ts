// Только для витрины. Нет Pinia клиента, RPC, персональной истории или записи в настройки.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter, useRoute } from 'vue-router'
import { version } from '../../../../../package.json'
import {
  DEFAULT_HEADER_LAYOUT,
  DEFAULT_MENU_LAYOUT,
  DEFAULT_SIDEBAR_LAYOUT,
  DEFAULT_SIDEBAR_BLOCKS,
  type LayoutEntry,
  type SidebarItemId,
} from '@/stores/header-layout'
import { MENU_ITEM_PATHS, sidebarDestination } from '@/features/navigation/destinations'
import { MAX_HISTORY_LENGTH } from '@/stores/search-store-consts'
import type { PageWidth } from '@/composables/use-page-width'
import { actions, type ShellState, type Command } from '../../layout/navigation'
import { useShellEnvironment } from '@/composables/use-shell-environment'
import { useDocumentTitle } from '@/composables/use-document-title'
import { useShowcase } from '../use-showcase'

const visible = <T extends string>(entries: readonly LayoutEntry<T>[]) =>
  entries.filter((e) => e.visible).map((e) => e.id)
const sidebar = visible(DEFAULT_SIDEBAR_LAYOUT)
const blocks = visible(DEFAULT_SIDEBAR_BLOCKS)
const menu = visible(DEFAULT_MENU_LAYOUT).filter((id) => id !== 'myFiles' && id !== 'mesh')
const header = visible(DEFAULT_HEADER_LAYOUT).filter((id) => id !== 'tor' && id !== 'ipfs')
const pinned = [{ id: 'barteron.pocketnet.app', name: 'Barteron NextGen' }]
const profiles = ['Orbit Studio', 'Atlas', 'Nova', 'Pixel']
const commands = [...new Set([...sidebar, ...blocks, ...menu, ...header, 'search'] as const)]
const paths = new Map<Command, string>()
for (const id of commands) {
  const dest = sidebar.includes(id as SidebarItemId)
    ? sidebarDestination(id as SidebarItemId)
    : null
  const path = dest?.path ?? MENU_ITEM_PATHS[id as keyof typeof MENU_ITEM_PATHS] ?? '/' + id
  paths.set(id, dest?.query ? path + '?feedMode=' + dest.query.feedMode : path)
}
paths.set('services', '/miniapps')
paths.set('app:barteron.pocketnet.app', '/app/barteron.pocketnet.app')

interface Result {
  id: string
  label: string
  detail?: string
}
export function useShellPreview() {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  useShellEnvironment()
  const kit = useShowcase()
  const width = ref<PageWidth>('limited')
  const user = ref(0)
  const badges = ref({ messenger: 3, notifications: 1 })
  const query = ref('')
  const history = ref<Result[]>([])
  const notice = ref('')
  const current = computed(() => {
    if (route.path === '/search') return 'search'
    if (route.path === '/profile') return 'profile'
    return [...paths].find(([, path]) => path === route.fullPath)?.[0] ?? 'feed'
  })
  function label(id: Command) {
    if (id === 'update') return t('update.checkUpdates')
    if (id === 'compose') return t('postCard.createPost')
    if (id === 'refresh') return t('postCard.refreshFeed')
    if (id.startsWith('app:')) return pinned[0]!.name
    return t(actions[id as keyof typeof actions][0])
  }
  const profile = computed(
    () => profiles.find((p) => p === route.query.user) ?? profiles[user.value]
  )
  const state = computed<ShellState>(() => ({
    title: current.value === 'profile' ? (profile.value ?? label('profile')) : label(current.value),
    active: current.value,
    dark: kit.dark.value,
    width: width.value,
    account: user.value < 0 ? undefined : { name: profiles[user.value]!, balance: '12.80 PKOIN' },
    sidebar,
    menu,
    header,
    blocks,
    pinned,
    version: `v${version}`,
    messenger: true,
    badges: user.value < 0 ? {} : badges.value,
  }))
  useDocumentTitle(() => state.value.title)
  const tags = computed(() => [...new Set(kit.categories.value.flatMap((c) => c.tags.split(' ')))])
  const authors = computed(() =>
    profiles.slice(1).map((name, i) => ({ name, topic: kit.categories.value[i + 3]?.label }))
  )
  function resetSession(index: number) {
    user.value = index
    history.value = []
    query.value = ''
    kit.selected.value.clear()
    kit.custom.value = []
    badges.value = { messenger: 0, notifications: 0 }
    void router.replace('/')
  }
  function command(id: Command) {
    if (id === 'theme') {
      kit.dark.value = !kit.dark.value
      return
    }
    if (id === 'pageWidth') {
      width.value = width.value === 'limited' ? 'full' : 'limited'
      return
    }
    if (id === 'switchAccount') {
      resetSession(user.value === 0 ? 1 : 0)
      return
    }
    if (id === 'signout') {
      resetSession(-1)
      return
    }
    if (id === 'signIn') {
      resetSession(0)
      return
    }
    if (id === 'subscriptions' && user.value < 0) {
      notice.value = label('signIn')
      return
    }
    if (id === 'notifications' || id === 'messenger') badges.value[id] = 0
    const path = paths.get(id)
    if (!path || id === 'reportBug') {
      notice.value = label(id)
      return
    }
    if (path === route.fullPath) window.scrollTo(0, 0)
    else void router.push(path)
  }
  const searchIndex = computed<Result[]>(() => [
    ...commands
      .filter((id) => !['services', 'search', 'theme', 'pageWidth'].includes(id))
      .map((id) => ({ id, label: label(id) })),
    ...profiles.map((name) => ({
      id: 'user:' + name,
      label: name,
      detail: t('accountMsg.menuProfile'),
    })),
    ...pinned.map((p) => ({ id: 'app:' + p.id, label: p.name })),
    ...kit.categories.value.map((c) => ({
      id: 'category:' + c.id,
      label: c.label,
      detail: c.tags,
    })),
  ])
  function matches(text: string) {
    const value = text.trim().toLowerCase()
    return searchIndex.value.filter((r) =>
      (r.label + ' ' + (r.detail ?? '')).toLowerCase().includes(value)
    )
  }
  const recent = computed(() => !query.value.trim() && history.value.length > 0)
  const suggestions = computed(() =>
    recent.value ? history.value : matches(query.value).slice(0, 8)
  )
  const term = computed(() => (typeof route.query.q === 'string' ? route.query.q : ''))
  const results = computed(() => matches(term.value))
  function remove(id: string) {
    history.value = history.value.filter((i) => i.id !== id)
  }
  function remember(item: Result) {
    remove(item.id)
    history.value = [item, ...history.value].slice(0, MAX_HISTORY_LENGTH)
    query.value = ''
  }
  function search(q: string) {
    remember({ id: 'query:' + q, label: q })
    void router.push({ path: '/search', query: { q } })
  }
  function choose(id: string) {
    if (id.startsWith('query:')) return search(id.slice(6))
    const result = searchIndex.value.find((item) => item.id === id)
    if (!result) return
    remember(result)
    if (id.startsWith('user:'))
      void router.push({ path: '/profile', query: { user: result.label } })
    else if (id.startsWith('category:'))
      void router.push({ path: '/search', query: { q: result.label } })
    else command(id as Command)
  }
  watch(
    () => route.fullPath,
    () => {
      notice.value = ''
      query.value = ''
    }
  )
  return {
    ...kit,
    state,
    authors,
    tags,
    current,
    notice,
    command,
    query,
    history,
    recent,
    suggestions,
    term,
    results,
    remove,
    search,
    choose,
  }
}

import type { Component } from 'vue'
import type {
  HeaderItemId,
  MenuItemId,
  SidebarBlockId,
  SidebarItemId,
} from '@/stores/header-layout'
import type { PageWidth } from '@/composables/use-page-width'
import {
  ArrowLeftRight,
  Bell,
  Blocks,
  Bookmark,
  Bug,
  CalendarClock,
  CircleHelp,
  CirclePlay,
  Crown,
  Expand,
  FileText,
  Files,
  Globe,
  Hash,
  Headphones,
  Hourglass,
  House,
  Layers,
  LayoutGrid,
  Library,
  Lock,
  LogIn,
  LogOut,
  MessageCircle,
  Moon,
  RadioTower,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Trophy,
  UserRound,
  UserPlus,
  Users,
  Wallet,
} from '@lucide/vue'

export type Command =
  | HeaderItemId
  | MenuItemId
  | SidebarBlockId
  | SidebarItemId
  | 'search'
  | 'signIn'
  | 'register'
  | 'registrationStatus'
  | 'finishRegistration'
  | 'lockApp'
  | 'switchAccount'
  | 'signout'
  | 'pending'
  | 'scheduled'
  | 'update'
  | 'compose'
  | 'refresh'
  | `app:${string}`

export interface ShellState {
  title: string
  active?: Command
  dark: boolean
  width: PageWidth
  account?: {
    name: string
    balance?: string
    avatar?: string
    sessionActions?: boolean
    unfinished?: boolean
    registering?: boolean
    lock?: boolean
  }
  torRouteProblem?: boolean
  header: readonly HeaderItemId[]
  menu: readonly MenuItemId[]
  sidebar: readonly SidebarItemId[]
  blocks: readonly SidebarBlockId[]
  pinned: readonly { id: string; name: string; icon?: string }[]
  badges?: Partial<Record<Command, number>>
  messenger: boolean
  version?: string
  downloadLabel?: string
  updateStatus?: string
  checking?: boolean
}

export interface Action {
  id: Command
  label: string
  icon: Component
  badge?: number
  image?: string
}

export const actions = {
  feed: ['sidebarData.tabs.feed', House],
  subscriptions: ['sidebarData.tabs.subscriptions', Users],
  video: ['sidebarData.tabs.video', CirclePlay],
  audio: ['sidebarData.tabs.audio', Headphones],
  articles: ['sidebarData.tabs.articles', FileText],
  favorites: ['sidebarData.tabs.favorites', Bookmark],
  collections: ['sidebarData.tabs.collections', Library],
  discussed: ['sidebarData.tabs.discussed', Star],
  miniApps: ['sidebarData.tabs.miniApps', LayoutGrid],
  topAccounts: ['sidebarData.tabs.topAccounts', Trophy],
  explorer: ['sidebarData.tabs.explorer', Blocks],
  help: ['sidebarData.tabs.help', CircleHelp],
  reportBug: ['header.reportBug', Bug],
  feedSettings: ['settings.layout.blockFeedSettings', SlidersHorizontal],
  categories: ['sidebar.categories', Layers],
  tags: ['sidebar.trendingTags', Hash],
  services: ['miniapps.pageTitle', LayoutGrid],
  notifications: ['header.notifications', Bell],
  pending: ['header.pendingTitle', Hourglass],
  scheduled: ['header.scheduledTitle', CalendarClock],
  messenger: ['bottomNav.messenger', MessageCircle],
  tor: ['Tor', ShieldCheck],
  ipfs: ['IPFS', Globe],
  theme: ['settings.layout.itemTheme', Moon],
  pageWidth: ['settings.layout.itemPageWidth', Expand],
  profile: ['accountMsg.menuProfile', UserRound],
  wallets: ['accountMsg.menuWallets', Wallet],
  paidSubscriptions: ['accountMsg.menuPaidSubscriptions', Crown],
  mediaStudio: ['accountMsg.menuMyVideos', CirclePlay],
  myFiles: ['accountMsg.menuMyFiles', Files],
  limits: ['accountMsg.menuLimits', Hourglass],
  mesh: ['accountMsg.menuMesh', RadioTower],
  settings: ['accountMsg.menuSettings', Settings],
  search: ['bottomNav.search', Search],
  signIn: ['header.signIn', LogIn],
  register: ['header.register', UserPlus],
  registrationStatus: ['accountMsg.validationTitle', Hourglass],
  finishRegistration: ['accountMsg.menuFinishRegistration', UserPlus],
  lockApp: ['appLock.menuLock', Lock],
  switchAccount: ['accountMsg.menuSwitchAccount', ArrowLeftRight],
  signout: ['accountMsg.menuSignOut', LogOut],
} satisfies Record<
  Exclude<Command, 'update' | 'compose' | 'refresh' | `app:${string}`>,
  [string, Component]
>

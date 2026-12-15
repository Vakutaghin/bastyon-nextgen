import type { HeaderItemId, MenuItemId, SidebarItemId } from '@/stores/header-layout'

/** Куда ведут пункты меню; профиль — по имени, его адрес считает меню, «Сообщить об ошибке» — действие. */
export const MENU_ITEM_PATHS: Partial<Record<MenuItemId, string>> = {
  wallets: '/wallets',
  paidSubscriptions: '/paid-subscriptions',
  mediaStudio: '/my-videos',
  collections: '/collections',
  myFiles: '/my-files',
  limits: '/limits',
  mesh: '/mesh',
  help: '/help',
  settings: '/settings',
}

/**
 * Значки, которые помещаются в тесную шапку телефона; остальное там — в боковом
 * меню. Tor — тоже: на Android меню Tor больше негде открыть.
 */
export const PHONE_HEADER_ITEMS: readonly HeaderItemId[] = ['notifications', 'theme', 'tor']

export const SECTION_PATHS = {
  miniApps: '/miniapps',
  explorer: '/explorer',
  help: '/help',
  topAccounts: '/top',
  collections: '/collections',
  video: '/video',
  audio: '/audio',
} satisfies Partial<Record<SidebarItemId, string>>

export const FEED_MODES = {
  feed: null,
  subscriptions: 'subscriptions',
  articles: 'article',
  favorites: 'favorites',
  discussed: 'discussed',
} as const

export function sidebarDestination(key: SidebarItemId) {
  if (key === 'reportBug') return null
  if (key in SECTION_PATHS) return { path: SECTION_PATHS[key as keyof typeof SECTION_PATHS] }
  const feedMode = FEED_MODES[key as keyof typeof FEED_MODES]
  return { path: '/', query: feedMode ? { feedMode } : undefined }
}

export function isSectionPath(path: string, base: string): boolean {
  return path === base || path.startsWith(base + '/')
}

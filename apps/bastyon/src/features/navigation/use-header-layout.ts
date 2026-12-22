import { computed, type ComputedRef } from 'vue'
import { isTauriEnv } from '@/helpers/api/request-tor'
import { isAndroidTor } from '@/helpers/tor/tor-bridge'
import { isRadioSupported } from '@/mesh/radio/platform'
import { useTorStore } from '@/stores/tor-store'
import { useHeaderLayoutStore } from '@/stores/header-layout-store'
import {
  DEFAULT_MENU_LAYOUT,
  LOCKED_MENU_ITEMS,
  type HeaderItemId,
  type MenuItemId,
  type SidebarBlockId,
  type SidebarItemId,
} from '@/stores/header-layout'

/** Меню по умолчанию на этой платформе — без своей раскладки и без Pinia. */
export function defaultMenuItems(): MenuItemId[] {
  return DEFAULT_MENU_LAYOUT.filter((e) => e.visible && !unavailableReason(e.id)).map((e) => e.id)
}

/**
 * Почему пункта здесь нет: i18n-ключ причины или null, если он есть. IPFS и
 * «Мои файлы» — своя нода, только в приложении для компьютера; Tor и радио
 * mesh — ещё и на Android.
 */
export function unavailableReason(
  id: HeaderItemId | MenuItemId | SidebarItemId | SidebarBlockId
): string | null {
  switch (id) {
    case 'ipfs':
    case 'myFiles':
      return isTauriEnv() ? null : 'settings.layout.desktopOnly'
    case 'tor':
      return isTauriEnv() || isAndroidTor() ? null : 'settings.layout.desktopAndAndroid'
    case 'mesh':
      return isRadioSupported() ? null : 'settings.layout.desktopAndAndroid'
    default:
      return null
  }
}

export function isLockedMenuItem(id: MenuItemId): boolean {
  return LOCKED_MENU_ITEMS.includes(id)
}

/** Что сейчас показывать: видимые пункты, которые есть на этой платформе, по порядку. */
export function useHeaderLayout(): {
  headerItems: ComputedRef<HeaderItemId[]>
  menuItems: ComputedRef<MenuItemId[]>
  sidebarItems: ComputedRef<SidebarItemId[]>
  sidebarBlocks: ComputedRef<SidebarBlockId[]>
} {
  const layout = useHeaderLayoutStore()
  const tor = useTorStore()
  void layout.ensureLoaded()
  const shown = <Id extends HeaderItemId | MenuItemId | SidebarItemId | SidebarBlockId>(
    list: { id: Id; visible: boolean }[]
  ) => list.filter((e) => e.visible && !unavailableReason(e.id)).map((e) => e.id)
  return {
    headerItems: computed(() => {
      const items = shown(layout.headerLayout)
      // В том числе при потере плагина или скрытом значке. Раскладку не меняем.
      if (tor.routeProblem && !items.includes('tor')) items.unshift('tor')
      return items
    }),
    menuItems: computed(() => shown(layout.menuLayout)),
    sidebarItems: computed(() => shown(layout.sidebarLayout)),
    sidebarBlocks: computed(() => shown(layout.blocksLayout)),
  }
}

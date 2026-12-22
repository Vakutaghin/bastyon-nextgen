import { useI18n } from 'vue-i18n'
import { useHeaderLayoutStore } from '@/stores/header-layout-store'
import type {
  HeaderItemId,
  MenuItemId,
  SidebarBlockId,
  SidebarItemId,
} from '@/stores/header-layout'
import { isLockedMenuItem, unavailableReason } from '@/features/navigation/use-header-layout'
import { resetSidebarBlock } from './reset-sidebar-block'
export function useLayoutTab() {
  const { t } = useI18n()
  const layout = useHeaderLayoutStore()
  void layout.ensureLoaded()

  function reasonOf(id: string): string | null {
    return unavailableReason(id as HeaderItemId | MenuItemId | SidebarItemId | SidebarBlockId)
  }

  /**
   * Что значит убрать значок. Колокольчик — только значок: уведомления
   * всплывают и без него. Tor и IPFS включают и выключают только в их значках —
   * скрытые, они работают как были, но управлять ими станет неоткуда.
   */
  function headerNote(id: string): string | null {
    switch (id as HeaderItemId) {
      case 'notifications':
        return 'settings.layout.noteNotifications'
      case 'tor':
      case 'ipfs':
        return 'settings.layout.noteNodeControls'
      case 'messenger':
        return 'settings.layout.noteMessenger'
      default:
        return null
    }
  }

  function menuNote(id: string): string | null {
    return isLockedMenuItem(id as MenuItemId) ? 'settings.layout.locked' : null
  }

  /** Без «Ленты» в панели на ленту ведёт логотип. */
  function sidebarNote(id: string): string | null {
    return (id as SidebarItemId) === 'feed' ? 'settings.layout.noteFeed' : null
  }

  /** Что сбросится, если блок скрыть (sidebar-blocks). */
  function blockNote(id: string): string | null {
    switch (id as SidebarBlockId) {
      case 'feedSettings':
        return 'settings.layout.noteFeedSettings'
      case 'categories':
        return 'settings.layout.noteCategories'
      case 'tags':
        return 'settings.layout.noteTags'
      default:
        return null
    }
  }

  async function toggleBlock(id: string, visible: boolean): Promise<void> {
    await layout.setVisible('blocks', id, visible)
    if (!visible) resetSidebarBlock(id as SidebarBlockId)
  }
  return {
    t,
    layout,
    reasonOf,
    headerNote,
    menuNote,
    sidebarNote,
    blockNote,
    toggleBlock,
    isLockedMenuItem,
  }
}

import { useSessionDialogs } from '@/features/auth/use-session-dialogs'
/**
 * Меню профиля + signout/sign-in. Подписывается на `modalStore.authModal`,
 * чтобы открывать/закрывать sign-in / register модалки извне (например,
 * при попытке открыть mini-app без аккаунта).
 *
 * См. CODE_AUDIT.md §1.
 */
import { computed, h, ref, type Component, type ComputedRef, type Ref } from 'vue'
import type { Router } from 'vue-router'
import type { useAuthStore } from '@/blockchain'
import type { useModalStore } from '@/stores/modal-store'
import { t } from '@/i18n'
import { LockOutlined, LogoutOutlined, SwapOutlined, UserAddOutlined } from '@/components/icons'
import type { MenuItem } from '@/components/menu'
import type { MenuItemId } from '@/stores/header-layout'
import {
  MENU_ITEMS,
  MENU_ITEM_PATHS,
  defaultMenuItems,
} from '@/b-components/header/header-layout/layout-items'

type AuthStore = ReturnType<typeof useAuthStore>
type ModalStore = ReturnType<typeof useModalStore>

export interface AccountMenu {
  signInModalOpen: Ref<boolean>
  accountSwitcherOpen: Ref<boolean>
  confirmSignOutOpen: Ref<boolean>
  menuItems: ComputedRef<MenuItem[]>
  openSignInModal: () => void
  handleSignInSuccess: () => void
  handleSignInCancel: () => void
  handleOpenSignIn: () => void
  handleOpenRegister: () => void
  handleMenuClick: (event: { key: string }) => Promise<void>
  handleAccountSwitcherClose: () => void
  handleAccountSwitcherRegister: () => void
  handleConfirmSignOut: () => void
  handleCancelSignOut: () => void
}

export interface AccountMenuOptions {
  authStore: AuthStore
  modalStore: ModalStore
  router: Router
  /** Открыть register-модалку (нужен флоу регистрации, который держится в use-registration-flow). */
  openRegister: () => void
  registerModalOpenRef: Ref<boolean>
  /** Незавершённая регистрация текущего аккаунта — пункт «Завершить регистрацию». */
  registrationUnfinished?: Ref<boolean>
  /**
   * Пункты по порядку — из Настройки → «Шапка и меню» (только те, что есть
   * на этой платформе). Без них — меню по умолчанию.
   */
  items?: Ref<MenuItemId[]>
  /** Замок приложения задан — пункт «Заблокировать» над «Сменить аккаунт». */
  lockEnabled?: Ref<boolean>
  lockApp?: () => void
}

export function useAccountMenu(opts: AccountMenuOptions): AccountMenu {
  const { authStore, router, openRegister } = opts
  const registrationUnfinished = opts.registrationUnfinished ?? ref(false)
  const lockEnabled = opts.lockEnabled ?? ref(false)

  const session = useSessionDialogs(opts)
  const { confirmSignOutOpen, accountSwitcherOpen } = session
  const userAddress = computed(() => authStore.getUserAddress)
  const userProfile = computed(() => authStore.getUserProfile)

  const profileLink = computed<string>(() => {
    if (userProfile.value?.name) return '/' + userProfile.value.name.toLowerCase()
    if (userAddress.value) return '/' + userAddress.value
    return '/'
  })

  const items = opts.items ?? computed(() => defaultMenuItems())

  /** Ключ пункта: путь раздела, у профиля — его ссылка, у действия — его id. */
  function keyOf(id: MenuItemId): string {
    if (id === 'profile') return profileLink.value
    return MENU_ITEM_PATHS[id] ?? id
  }

  /** Значок слева от подписи — тот же, что у пункта в «Шапке и меню» и в меню телефона. */
  const iconOf = (icon: Component) => () => h(icon)

  // Середина — из раскладки; «Завершить регистрацию» сверху и «Заблокировать»
  // / «Сменить аккаунт» / «Выйти» снизу не настраиваются.
  const menuItems = computed<MenuItem[]>(() => [
    ...(registrationUnfinished.value
      ? [
          {
            key: 'finishRegistration',
            label: t('accountMsg.menuFinishRegistration'),
            icon: iconOf(UserAddOutlined),
          },
          { type: 'divider' as const },
        ]
      : []),
    ...items.value.map((id) => ({
      key: keyOf(id),
      label: t(MENU_ITEMS[id].labelKey!),
      icon: iconOf(MENU_ITEMS[id].icon),
    })),
    { type: 'divider' as const },
    ...(lockEnabled.value
      ? [{ key: 'lockApp', label: t('appLock.menuLock'), icon: iconOf(LockOutlined) }]
      : []),
    { key: 'switchAccount', label: t('accountMsg.menuSwitchAccount'), icon: iconOf(SwapOutlined) },
    {
      key: 'signout',
      label: t('accountMsg.menuSignOut'),
      danger: true,
      icon: iconOf(LogoutOutlined),
    },
  ])

  async function handleMenuClick({ key }: { key: string }): Promise<void> {
    if (key === 'signout') {
      confirmSignOutOpen.value = true
    } else if (key === 'finishRegistration') {
      openRegister()
    } else if (key === 'reportBug') {
      // Чат поддержки — модуль мессенджера: грузится по нажатию.
      const { openSupportChat } = await import('../header-report-bug/open-support-chat')
      await openSupportChat()
    } else if (key === 'lockApp') {
      opts.lockApp?.()
    } else if (key === 'switchAccount') {
      accountSwitcherOpen.value = true
    } else if (key.startsWith('/')) {
      router.push(key)
    }
  }

  return { ...session, menuItems, handleMenuClick }
}

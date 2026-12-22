import { computed, ref, watch, type Ref } from 'vue'
import type { Router } from 'vue-router'
import type { useAuthStore } from '@/blockchain'
import type { useModalStore } from '@/stores/modal-store'

export interface SessionOptions {
  authStore: ReturnType<typeof useAuthStore>
  modalStore: ReturnType<typeof useModalStore>
  router: Router
  openRegister: () => void
  registerModalOpenRef: Ref<boolean>
}

export function useSessionDialogs({
  authStore,
  modalStore,
  router,
  openRegister,
  registerModalOpenRef,
}: SessionOptions) {
  const signInModalOpen = ref(false)
  const accountSwitcherOpen = ref(false)
  const confirmSignOutOpen = ref(false)

  const userAddress = computed(() => authStore.getUserAddress)
  const isAuthenticated = computed(() => authStore.isUserAuthenticated)

  function openSignInModal(): void {
    signInModalOpen.value = true
  }

  function handleSignInSuccess(): void {
    signInModalOpen.value = false
    // Данные пользователя загружаются автоматически в auth-store после успешного входа.
  }

  function handleSignInCancel(): void {
    signInModalOpen.value = false
  }

  function handleOpenSignIn(): void {
    if (modalStore.authModal.isOpen) modalStore.openAuthModal('login')
    signInModalOpen.value = true
    registerModalOpenRef.value = false
  }

  function handleOpenRegister(): void {
    if (modalStore.authModal.isOpen) modalStore.openAuthModal('register')
    openRegister()
    signInModalOpen.value = false
  }

  function handleAccountSwitcherClose(): void {
    accountSwitcherOpen.value = false
  }

  /**
   * «Зарегистрироваться» в окне входа, открытом из «Сменить аккаунт» → «Добавить
   * аккаунт». Окно регистрации живёт здесь, в шапке: раньше вход просто
   * закрывался, и человек возвращался к списку аккаунтов.
   */
  function handleAccountSwitcherRegister(): void {
    accountSwitcherOpen.value = false
    openRegister()
  }

  async function handleSignOut(): Promise<void> {
    try {
      // Выходим только из текущего аккаунта, а не из всех.
      const currentAddress = authStore.getUserAddress
      if (currentAddress) {
        await authStore.removeAccount(currentAddress)
      } else {
        // Если адреса нет — обычный signOut.
        await authStore.signOut()
      }
    } catch {
      // Игнорируем ошибки при выходе.
    }
    router.push('/')
  }

  function handleConfirmSignOut(): void {
    confirmSignOutOpen.value = false
    handleSignOut()
  }

  function handleCancelSignOut(): void {
    confirmSignOutOpen.value = false
  }

  // Синхронизация состояния модалок авторизации с глобальным store.
  function syncAuthModal(isOpen: boolean): void {
    if (isOpen) {
      if (modalStore.authModal.mode === 'login') {
        signInModalOpen.value = true
        registerModalOpenRef.value = false
      } else {
        registerModalOpenRef.value = true
        signInModalOpen.value = false
      }
    } else {
      signInModalOpen.value = false
      registerModalOpenRef.value = false
    }
  }
  watch([() => modalStore.authModal.isOpen, () => modalStore.authModal.mode], ([open]) =>
    syncAuthModal(open)
  )
  // Окно могли попросить ещё до появления шапки: гостя, открывшего по ссылке
  // раздел для аккаунта, роутер просит войти при запуске.
  if (modalStore.authModal.isOpen) syncAuthModal(true)

  // Если пользователь закрыл модалку вручную — закрываем и в store.
  watch(signInModalOpen, (isOpen) => {
    if (!isOpen && modalStore.authModal.isOpen && modalStore.authModal.mode === 'login') {
      modalStore.closeAuthModal()
    }
  })

  watch(registerModalOpenRef, (isOpen) => {
    if (!isOpen && modalStore.authModal.isOpen && modalStore.authModal.mode === 'register') {
      modalStore.closeAuthModal()
    }
  })

  // При смене адреса загружаем полное состояние пользователя.
  watch(userAddress, async (newAddress, oldAddress) => {
    if (newAddress && newAddress !== oldAddress && isAuthenticated.value) {
      // Очистка профиля выполняется в `switchAccount`, но на всякий случай
      // проверяем здесь, чтобы не показывать данные предыдущего аккаунта.
      const profile = authStore.getUserProfile
      if (profile) {
        const profileAddress = (profile as { address?: string })?.address
        if (profileAddress && profileAddress !== newAddress) {
          await authStore.fetchUserState()
        } else if (!profileAddress) {
          await authStore.fetchUserState()
        }
      } else {
        await authStore.fetchUserState()
      }
    }
  })

  return {
    signInModalOpen,
    accountSwitcherOpen,
    confirmSignOutOpen,
    openSignInModal,
    handleSignInSuccess,
    handleSignInCancel,
    handleOpenSignIn,
    handleOpenRegister,
    handleAccountSwitcherClose,
    handleAccountSwitcherRegister,
    handleConfirmSignOut,
    handleCancelSignOut,
  }
}

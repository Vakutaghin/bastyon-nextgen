import { computed, inject, provide, type InjectionKey } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/blockchain'
import { useModalStore } from '@/stores/modal-store'
import { useRegistrationFlow } from '@/features/auth/use-registration-flow'
import { useSessionDialogs } from '@/features/auth/use-session-dialogs'

const key: InjectionKey<ReturnType<typeof provideSession>> = Symbol('orbit-session')
export function provideSession() {
  const authStore = useAuthStore()
  const registration = useRegistrationFlow({
    authStore,
    isAuthenticated: computed(() => authStore.isUserAuthenticated),
  })
  const session = useSessionDialogs({
    authStore,
    modalStore: useModalStore(),
    router: useRouter(),
    openRegister: registration.openRegisterModal,
    registerModalOpenRef: registration.registerModalOpen,
  })
  const value = { ...registration, ...session }
  provide(key, value)
  return value
}
export const useSession = () => inject(key, null)

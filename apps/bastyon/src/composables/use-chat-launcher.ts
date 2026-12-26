import { computed, inject, type InjectionKey, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAppPreferencesStore } from '@/stores/app-preferences-store'

// URL один и тот же для встроенного рынка и резервного сайта.
// Режим сообщает сама страница, только своей оболочке Bastyon.
export const embeddedMarketKey: InjectionKey<Ref<boolean>> = Symbol('embedded-market')

export function useChatLauncher() {
  const route = useRoute()
  const prefs = useAppPreferencesStore()
  const embedded = inject(embeddedMarketKey, null)
  return computed(() => prefs.chatButton && (route.name !== 'mini-app' || !!embedded?.value))
}

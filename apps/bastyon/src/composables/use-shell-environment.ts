import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { watchSoftKeyboard } from '@/composables/use-soft-keyboard'
import { useRouteAnnouncer } from '@/composables/use-route-announcer'
import { installLiveRegions } from '@/helpers/a11y/announce'

/** Часть оболочки, для которой не нужны авторизация и база клиента. */
export function useShellEnvironment() {
  useRouteAnnouncer(useRouter())
  onMounted(() => {
    installLiveRegions()
    watchSoftKeyboard()
  })
}

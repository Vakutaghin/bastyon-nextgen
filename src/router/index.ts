import { clientRoutes, redirectMediaFeed } from './routes'
import { createRouter, createWebHistory } from 'vue-router'
import { getActivePinia } from 'pinia'
import { useAuthStore } from '@/blockchain'
import { requireAuth } from '@/composables/use-auth-gate'
import { installRouteTitles } from './route-titles'

import { pages, devUi } from '@/design-manager/pages'

/** Маршруты, для которых нужна авторизация (перед проверкой вызываем restoreSession). */
const AUTH_REQUIRED_NAMES = new Set([
  'limits',
  'wallets',
  'settings',
  'my-videos',
  'paid-subscriptions',
  'my-files',
  'mesh',
  'library',
])

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),

  routes: clientRoutes(pages, import.meta.env.DEV ? devUi : undefined),
})

router.beforeEach(redirectMediaFeed)
router.beforeEach(async (to, from) => {
  const compose = to.name === 'compose'
  if (!compose && !AUTH_REQUIRED_NAMES.has(to.name as string)) return
  const pinia = getActivePinia()
  if (!pinia) return
  const authStore = useAuthStore(pinia)
  // Ключ черновика выбирается при создании формы. На холодном старте
  // дожидаемся владельца, сохраняя возможность открыть редактор гостем.
  if (compose) {
    if (authStore.isAuthRestoring) await authStore.restoreSession()
    return
  }
  await authStore.restoreSession()
  if (authStore.isUserAuthenticated) return
  // Гостю — окно входа, а раздел откроется после входа. Раньше гостя молча
  // уводило на ленту, и казалось, что пункт меню не работает. Переход изнутри
  // приложения отменяем: гость остаётся там, где был. По ссылке и при запуске
  // под окном входа показываем ленту.
  requireAuth(() => void router.push(to.fullPath))
  return from.matched.length > 0 ? false : { path: '/', replace: true }
})

installRouteTitles(router)

export default router

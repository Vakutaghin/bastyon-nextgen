// Только для разработки. Публичная лента без восстановления сессии и разблокировки.
import '@/polyfills'
import { createApp, h } from 'vue'
import { createPinia } from 'pinia'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { RouterView, createRouter, createWebHashHistory } from 'vue-router'
import '@fontsource-variable/geist'
import { initDatabase } from '@/db/database'
import { queryClient } from '@/query-client'
import { initTheme } from '@/composables/use-theme'
import { initPageWidth } from '@/composables/use-page-width'
import { setupAppPreferences } from '@/composables/use-app-preferences-effects'
import { watchTorMedia } from '@/helpers/tor/tor-media-policy'
import { useTorStore } from '@/stores/tor-store'
import { useFiltersStore } from '@/stores/filters-store'
import { i18n, initI18n } from '@/i18n'
import { installPopupClickShield } from '@/helpers/common/popup-click-shield'
import { installDialogs } from '@/services/dialogs'
import { orbitDialogs } from './overlays/dialogs'
import './theme.css'
import ClientLayout from './layout/client-layout.vue'
import { clientRoutes, redirectMediaFeed } from '@/router/routes'
import { pages } from './pages'
import { installRouteTitles } from '@/router/route-titles'

installDialogs(orbitDialogs)
initTheme()
initPageWidth()
installPopupClickShield()
const app = createApp({
  setup: () => () =>
    router.currentRoute.value.name === 'embed-post'
      ? h(RouterView)
      : h(ClientLayout, { standalone: true }),
})
const pinia = createPinia()
app.provide('theme', {}).use(pinia).use(VueQueryPlugin, { queryClient }).use(i18n)
watchTorMedia(useTorStore(pinia))
await Promise.all([initI18n(), initDatabase()])
await Promise.all([
  useTorStore(pinia).hydrate(),
  useFiltersStore(pinia).init(),
  setupAppPreferences(),
])
const router = createRouter({
  history: createWebHashHistory(),
  routes: [...clientRoutes(pages), { path: '/:pathMatch(.*)*', redirect: '/' }],
  scrollBehavior: (to, from, saved) => {
    if (to.name === 'help') return false
    if (to.name === 'profile' && to.path === from.path && !saved) return false
    return saved ?? { top: 0 }
  },
})
// Встроенный документ никогда не открывает оболочку и ее настройки.
if (window.top !== window.self)
  router.beforeEach(
    (to) => to.name === 'embed-post' || { name: 'embed-post', params: { txid: 'invalid' } }
  )
router.beforeEach(redirectMediaFeed)
installRouteTitles(router)
app.use(router)
await router.isReady()
app.mount('#app')

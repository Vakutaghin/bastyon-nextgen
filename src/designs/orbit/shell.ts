// Отдельный запуск оболочки. Данные и действия витрины не попадают в клиент.
import { createApp, h } from 'vue'
import { RouterView, createRouter, createWebHashHistory } from 'vue-router'
import '@fontsource-variable/geist'
import { i18n, initI18n } from '@/i18n'
import { installPopupClickShield } from '@/helpers/common/popup-click-shield'
import './theme.css'
import ShellPreview from './showcase/shell/shell-preview.vue'

await initI18n()
installPopupClickShield()
const router = createRouter({
  history: createWebHashHistory(),
  routes: [{ path: '/:pathMatch(.*)*', component: ShellPreview }],
  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
})
const app = createApp({ setup: () => () => h(RouterView) })
app.provide('theme', {}).use(i18n).use(router)
await router.isReady()
app.mount('#app')

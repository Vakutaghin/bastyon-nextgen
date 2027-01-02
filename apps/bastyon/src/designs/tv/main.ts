import '@/polyfills'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { queryClient } from '@/query-client'
import { initDatabase } from '@/db/database'
import { i18n, initI18n } from '@/i18n'
import { useTorStore } from '@/stores/tor-store'
import { warmUpProxies } from '@/helpers/api/request'
import Tv from './tv.vue'
import '@fontsource-variable/geist'

async function boot() {
  const app = createApp(Tv)
  const pinia = createPinia()
  app.provide('theme', {})
  app.use(pinia)
  app.use(i18n)
  app.use(VueQueryPlugin, { queryClient })
  await initI18n()
  await useTorStore(pinia).prepareRoute()
  void initDatabase().catch(() => {})
  warmUpProxies()
  app.mount('#app')
}
void boot()

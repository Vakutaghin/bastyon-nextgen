// Load Pinia before router devtools, including in frames without localStorage.
import { createPinia } from 'pinia'
import {
  createQueryClient,
  installTxRefresh,
  i18n,
  setLocale,
  installErrorHandler,
  createAppRouter,
  useLocaleStore,
  useSessionStore,
  useThemeStore,
  useTxStore,
  versionKey,
} from '@nextgen/barteron/ui'
import '@fontsource-variable/onest'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-500.css'
import '@nextgen/barteron/styles.css'
import { createWebHistory } from 'vue-router'
import { connect } from './connect'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { createApp } from 'vue'
import App from './App.vue'
import { followHostRoutes } from './web/host-route'

async function bootstrap() {
  const pinia = createPinia()
  const queryClient = createQueryClient()
  const router = createAppRouter(createWebHistory())
  if (import.meta.env.VITE_SHOWCASE === 'true') {
    const { installShowcase } = await import('@nextgen/barteron/testing')
    installShowcase(router)
  }
  const app = createApp(App).use(pinia).use(VueQueryPlugin, { queryClient }).use(i18n).use(router)
  app.provide(versionKey, __APP_VERSION__)
  installErrorHandler(app)
  useThemeStore(pinia).apply()
  // Texts come per language: the first ones before anything is drawn.
  void setLocale(i18n.global.locale.value).then(() => app.mount('#app'))

  const session = useSessionStore(pinia)
  const tx = useTxStore(pinia)
  // The user's language choice goes on top of Bastyon's.
  useLocaleStore(pinia)
  installTxRefresh(queryClient, tx, () => session.address)

  void session
    .start(() =>
      connect({
        sdkHost: import.meta.env.VITE_SDK_HOST,
        allowMock: import.meta.env.VITE_ALLOW_MOCK === 'true',
      })
    )
    .then(() => {
      session.sdk?.on(
        'balance',
        () => void queryClient.invalidateQueries({ queryKey: ['barteron', 'bastyon', 'balance'] })
      )
      // The previous Bastyon asks to open another Barteron page (a link from a chat).
      if (session.sdk && session.mode === 'bastyon') followHostRoutes(session.sdk, router)
      return tx.start()
    })

  if (import.meta.env.MODE === 'capacitor') {
    void import('./standalone/platform/android').then(({ installAndroidBack }) =>
      installAndroidBack(router)
    )
  }
}
void bootstrap()

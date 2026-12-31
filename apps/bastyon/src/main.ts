// Buffer / process polyfills + ранние error-listeners. ДОЛЖНО быть первым импортом —
// инициализирует globalThis до того, как тела других модулей начнут исполняться.
import './polyfills'

// Подавление шума в консоли (`console.log` + matrix-js-sdk).
// Раскрыть обратно: localStorage.setItem('debug', '1') и перезагрузить.
import './silence-console'

// Инициализация темы — до монтирования, чтобы избежать FOUC.
import { initTheme } from '@/composables/use-theme'
initTheme()

// Ширина страницы — тоже до монтирования: иначе страница прыгает по ширине.
import { initPageWidth } from '@/composables/use-page-width'
initPageWidth()

// Увеличение щипком — на сайте в браузере телефона; в приложениях и Safari
// на iPhone запрет масштаба остаётся (helpers/a11y/viewport-zoom).
import { Capacitor } from '@capacitor/core'
import { isTauriEnv } from '@/helpers/api/request-tor'
import { allowPinchZoom, isIosBrowser } from '@/helpers/a11y/viewport-zoom'
allowPinchZoom({
  native: Capacitor.isNativePlatform() || isTauriEnv(),
  ios: isIosBrowser(navigator),
})

// Инициализация локали — до монтирования, чтобы <html lang> и тексты
// сразу соответствовали выбранному языку.
import { i18n, initI18n } from '@/i18n'
await initI18n()

import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { orbitOnly } from '@/design-manager/selection'
import { installDesignDialogs } from '@/design-manager/dialogs'
// Шрифты интерфейса лежат в бандле, а не на Google Fonts: CSP, Tor и офлайн в
// десктопе. Браузер качает только нужные подмножества (unicode-range).
import '@fontsource-variable/geist'
import '@fontsource-variable/geist/wght-italic.css'
import '@fontsource-variable/geist-mono'

import App from '@/src.vue'
import router from '@/router'
import { initCapacitor } from '@mobile/bootstrap'
import { setupDeepLinks } from '@/composables/use-deep-links'
import { setupBackButton } from '@/composables/use-back-button'
import { setupAppPreferences } from '@/composables/use-app-preferences-effects'
import { startUsageHeartbeat } from '@/helpers/usage-stats/usage-heartbeat'
import { setupQuitShortcut } from '@/helpers/desktop/quit-shortcut'
import { installDropGuard } from '@/helpers/common/drop-guard'
import { installPopupClickShield } from '@/helpers/common/popup-click-shield'
import { watchMainThreadStalls } from '@/helpers/diagnostics/main-thread-stalls'
import { initDatabase } from '@/db/database'
import { startSavedUserNames } from '@/services/user-names-saved'
import { startAvatarThumbs } from '@/services/avatar-thumbs'
import { watchTorMedia } from '@/helpers/tor/tor-media-policy'
import { useTorStore, useUIStore } from '@/stores'
import { useModalStore } from '@/stores/modal-store'
import { useAppLockStore } from '@/stores/app-lock-store'
import { configureUnlockUi, ensureVaultUnlocked } from '@/blockchain/storage/vault/vault-unlock'
import { onAppForeground } from '@/helpers/common/app-foreground'
import { onNetworkBack } from '@/helpers/api/reachability'
import { connectionState } from '@/helpers/api/direct-nodes/connection-state'
import { forgetProxyHealth } from '@/helpers/api/node-selector'
import { refreshDirectNodes } from '@/helpers/api/direct-nodes/node-pool'
import { resetRoute } from '@/helpers/api/direct-nodes/connection-route'
import { forgetProbes } from '@/helpers/api/reachability'
import { warmUpProxies } from '@/helpers/api/request'
import { useMessengerStore } from '@/features/messenger/store'
import { bootMiniApps } from '@/mini-apps/core/use-mini-app-bridge'
import { installGlobalErrorHandler } from '@/composables/use-error-boundary'
import { queryClient, resumeTorQueries } from './query-client'

// База открывается первой: сторы ниже читают её сразу (язык, уведомления), и
// без этого Dexie открывала её сама — мимо проверки старой схемы в
// initDatabase. Обращения через withDb ждут открытия.
const dbReady = initDatabase()
// Имена и превью аватарок прошлых запусков: подписи сразу с ником и
// аватаркой, и без сети тоже.
void dbReady.then(() => Promise.all([startAvatarThumbs(), startSavedUserNames()])).catch(() => {})

const app = createApp(App)
const pinia = createPinia()

// vue3-styled-components вызывает `inject('theme')` без дефолта в setup КАЖДОГО
// styled-компонента (vue-styled-components.es.js:2981). Тема у нас живёт целиком в
// CSS-переменных (COLORS → var(--…)), поэтому `provide('theme')` нигде нет — и Vue
// сыпет «injection "theme" not found» на каждый тег. Отдаём пустой стаб на корне
// приложения: styled-компоненты props.theme не читают, так что значение неважно —
// важно лишь, чтобы inject разрешился и предупреждение исчезло.
app.provide('theme', {})

// Глобальный обработчик ошибок (Vue + window + Promise rejections).
// Должен быть установлен до монтирования, иначе ошибки во время бутстрапа
// не попадают в обработчик.
installGlobalErrorHandler(app)

app.use(pinia)
// Только локальный выбор и подтверждение защиты окна. Не ждём загрузки Tor или сети.
const torStore = useTorStore(pinia)
await torStore.prepareRoute()
watchTorMedia(torStore)
void torStore.hydrate()
const refreshTor = () => void torStore.refreshRoute()
watch(
  () => torStore.isReady,
  (ready) => {
    if (ready) void resumeTorQueries()
  }
)
onAppForeground(refreshTor)
onNetworkBack(refreshTor)
const connection = (navigator as Navigator & { connection?: EventTarget & { type?: string } })
  .connection
let lastNetworkType = connection?.type
function clearNetworkHealth() {
  forgetProbes()
  forgetProxyHealth()
  refreshDirectNodes()
}
watch(() => connectionState.mode, clearNetworkHealth, { flush: 'sync' })
function networkChanged() {
  resetRoute()
  clearNetworkHealth()
  refreshTor()
  warmUpProxies()
}
connection?.addEventListener?.('change', () => {
  // Chromium emits this on throughput and RTT changes too. Never interrupt
  // an active read just because the same mobile link became slower.
  if (!connection.type || connection.type === lastNetworkType) return
  lastNetworkType = connection.type
  networkChanged()
})
window.addEventListener('online', networkChanged)
if (!orbitOnly) {
  const { installDesignSwitch } = await import('@/design-manager/switch')
  installDesignSwitch(app, router)
}
app.use(VueQueryPlugin, { queryClient })
app.use(router)
// i18n: composition API mode.
app.use(i18n)
// Окна вопроса из кода (confirm / info / …) — с контекстом приложения: в их
// тексте работают i18n, роутер и сторы.
installDesignDialogs(app._context)

// Стор мессенджера поднимаем на буте: его watch'и (профили → диалоги) должны
// жить до первого initMatrix из auth-store.
useMessengerStore(pinia)
// Живую ноду ищем сразу, параллельно с запуском, а не с первым запросом ленты.
warmUpProxies()

// P0-1: мост разблокировки сейфа (passphrase-режим) + ранний старт разлока.
// Для passwordless — молчаливый авто-разлок; модалка не показывается. В embed
// модалки нет (hostAvailable=false), поэтому passphrase-сейф там просто не
// разлочится (публичный embed и не нуждается в доступе к кошельку).
const isEmbedRoute = (): boolean => router.currentRoute.value?.meta?.embed === true
configureUnlockUi({
  open: (phase, issue) => useModalStore(pinia).openVaultUnlock(phase, issue),
  // При недоступном сейфе PIN временно скрыт. До восстановления сессии вернём его.
  onDeviceRecovered: () => useAppLockStore(pinia).lock(),
  close: () => useModalStore(pinia).closeVaultUnlock(),
  hostAvailable: () => !isEmbedRoute(),
  // После подтверждённого сброса (ключ утерян / забыта passphrase) — сразу импорт по 12 словам.
  openImport: () => useModalStore(pinia).openAuthModal('login'),
})
// N7: до `router.isReady()` текущий маршрут — START_LOCATION с пустым meta,
// поэтому проверка «это embed?» здесь всегда возвращала false и разлок сейфа
// запускался в том числе на публичной embed-странице. Ждём готовности роутера.
// Системные ссылки `bastyon://…` (deep links) — Tauri, Android/iOS, PWA.
void router.isReady().then(() => setupDeepLinks(router))
// «Назад» на Android сначала закрывает открытое поверх — чат, картинку, окно поста.
void setupBackButton()
// Настройки устройства (анимации, масштаб) применяем до первой отрисовки ленты.
void setupAppPreferences()
// Ctrl+Q на Windows и Linux: крестик окно только прячет в трей.
setupQuitShortcut()
// Файл, брошенный мимо зон для файлов, не открывается вместо приложения.
installDropGuard()
// Нажатие мимо открытого меню только закрывает его, а не жмёт то, что под ним.
installPopupClickShield()
// Долгие блокировки главного потока — в сведения для поддержки.
watchMainThreadStalls()

void router.isReady().then(() => {
  if (isEmbedRoute()) return
  // Анонимная статистика использования; встроенный на чужой сайт пост её не шлёт.
  startUsageHeartbeat()
  // Fire-and-forget: модалка (если нужна) появится сразу после mount; restoreSession
  // дедупится тем же мемоизированным промисом (ensureVaultUnlocked) [A5].
  ensureVaultUnlocked().catch(() => {})
})
// Подтягиваем сохранённый язык из IndexedDB и применяем к vue-i18n + <html lang>.
useUIStore(pinia)
  .loadLanguage()
  .catch((e) => console.warn('[main] loadLanguage failed:', e))
// Matrix-логин запускает только auth-store (signIn/switchAccount/restoreSession →
// resetMessenger) — второй watcher здесь давал два параллельных логина (S11).

// Поднимаем mini-apps bridge как можно раньше — нужно чтобы window.message listener
// был активен до того как iframe миниаппы успеет загрузить SDK и отправить первое
// сообщение. Async-фаза (lazy import сторов) обычно резолвится в один микротаск.
bootMiniApps(router).catch((e) => console.warn('[main] bootMiniApps failed:', e))

// Инициализируем IndexedDB перед монтированием приложения.
// В Tauri/WebView IndexedDB может зависнуть — таймаут гарантирует монтирование и возможность отладки.
const MOUNT_TIMEOUT_MS = 5000
let mounted = false

function doMount() {
  if (mounted) return
  mounted = true

  try {
    app.mount('#app')
    // A slow but successful mount dismisses any early startup notice.
    window.dispatchEvent(new Event('bastyon-mounted'))
    initCapacitor().catch((e) => console.warn('[main] initCapacitor failed:', e))
  } catch (e) {
    window.dispatchEvent(new Event('bastyon-mount-failed'))
    console.error('[main] Mount failed:', e)
  }
}

dbReady
  .then(() => doMount())
  .catch((error) => {
    console.error('[main] initDatabase failed:', error)
    doMount()
  })

// Если IndexedDB завис (например в Tauri production), монтируем по таймауту.
setTimeout(() => {
  if (!mounted) {
    console.warn('[main] initDatabase timeout, mounting anyway')
    doMount()
  }
}, MOUNT_TIMEOUT_MS)

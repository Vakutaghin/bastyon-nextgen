import { useTemplateRef, computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { dialogs } from '@/services/dialogs'
import { useAppsStore } from '@/mini-apps/store/apps-store'
import { usePermissionsStore } from '@/mini-apps/store/permissions-store'
import { miniAppsBridge } from '@/mini-apps/core/bridge'
import { appBaseUrl } from '@/mini-apps/core/origin-guard'
import { onIframeLifecycleEvent } from '@/mini-apps/core/use-mini-app-bridge'
import { useTorMedia } from '@/composables/use-tor-media'

export function useMiniAppFrame(props: { appId: string; resolving?: boolean; innerPath?: string }) {
  const router = useRouter()
  const { t } = useI18n()
  const appsStore = useAppsStore()

  const app = computed(() => (props.resolving ? undefined : appsStore.byId(props.appId)))
  const { mediaBlocked } = useTorMedia()
  const attempt = ref(0)
  const iframeStatus = ref<'pending' | 'ready' | 'loaded-html' | 'load-error' | 'load-timeout'>(
    'pending'
  )

  const broken = computed(
    () => iframeStatus.value === 'load-error' || iframeStatus.value === 'load-timeout'
  )

  // Таймаут до сигнала готовности SDK. Если сервер миниаппы зависнет, без таймаута
  // спиннер останется навсегда. См. CODE_AUDIT.md §9.1.
  const IFRAME_LOAD_TIMEOUT_MS = 45_000
  let loadTimerId: ReturnType<typeof setTimeout> | null = null

  function clearLoadTimer() {
    if (loadTimerId != null) {
      clearTimeout(loadTimerId)
      loadTimerId = null
    }
  }

  function armLoadTimer() {
    clearLoadTimer()
    loadTimerId = setTimeout(() => {
      if (iframeStatus.value === 'pending' || iframeStatus.value === 'loaded-html') {
        iframeStatus.value = 'load-timeout'
      }
      loadTimerId = null
    }, IFRAME_LOAD_TIMEOUT_MS)
  }

  const loaderText = computed(() => {
    if (!app.value) return ''
    if (iframeStatus.value === 'load-error')
      return t('miniapps.loadFailed', { name: app.value.manifest.name })
    if (iframeStatus.value === 'load-timeout')
      return t('miniapps.notResponding', { name: app.value.manifest.name })
    if (iframeStatus.value === 'loaded-html')
      return t('miniapps.initializing', { name: app.value.manifest.name })
    return app.value.manifest.name
  })

  const iframeSrc = computed(() => {
    if (!app.value) return 'about:blank'
    const start = app.value.manifest.startUrl ?? ''
    const path = props.innerPath ?? ''
    const withScheme = appBaseUrl(app.value.scope)
    const tail = path || start
    return tail ? `${withScheme}/${tail.replace(/^\/+/, '')}` : withScheme
  })

  const frameKey = computed(() => JSON.stringify([props.appId, iframeSrc.value, attempt.value]))

  const iframeAllow = computed(() => {
    if (!app.value) return ''
    const map: Record<string, string> = {
      mobilecamera: 'camera',
      geolocation: 'geolocation',
      notifications: 'notifications',
    }
    const granted = app.value.grantedPermissions ?? []
    const features = granted.map((p) => map[p]).filter(Boolean)
    return ['clipboard-write', ...features].join('; ')
  })

  // Окно iframe — единственный источник сообщений, который bridge принимает от
  // этого приложения (S48). Привязываем при монтировании и на каждой перезагрузке
  // фрейма: popup, открытый миниаппой, имеет тот же origin, но это не её фрейм.
  const iframeRef = useTemplateRef<{ $el?: HTMLIFrameElement } | HTMLIFrameElement>('iframeRef')

  function iframeElement(): HTMLIFrameElement | null {
    const raw = iframeRef.value
    if (!raw) return null
    const el = '$el' in raw ? raw.$el : raw
    return el instanceof HTMLIFrameElement ? el : null
  }

  function attachFrameWindow() {
    const win = iframeElement()?.contentWindow ?? null
    miniAppsBridge.attachFrame(props.appId, win)
  }

  const onIframeLoad = () => {
    if (iframeStatus.value === 'pending') iframeStatus.value = 'loaded-html'
    attachFrameWindow()
  }
  const onIframeError = () => {
    iframeStatus.value = 'load-error'
    clearLoadTimer()
  }

  // `event: 'loaded'` от миниаппы → снимаем спиннер
  const onIframeEvent = (eventApp: { manifest: { id: string } }, event: string) => {
    if (eventApp.manifest.id === props.appId && event === 'loaded') {
      iframeStatus.value = 'ready'
      clearLoadTimer()
    }
  }

  onIframeLifecycleEvent.add(onIframeEvent)

  // Полноэкранный режим — скрываем хост-хедер через body class (см. style.css)
  const BODY_CLASS = 'miniapp-fullscreen'
  onMounted(() => {
    document.body.classList.add(BODY_CLASS)
    if (app.value && !mediaBlocked.value) armLoadTimer()
    attachFrameWindow()
  })

  // При смене источника iframe (новое приложение / innerPath) — перезапускаем
  // таймер и заново привязываем окно: :key пересоздаёт элемент.
  watch([frameKey, mediaBlocked], () => {
    miniAppsBridge.unregisterApp(props.appId)
    iframeStatus.value = 'pending'
    clearLoadTimer()
    if (mediaBlocked.value) usePermissionsStore().clearSessionGrants(props.appId)
    else if (app.value) armLoadTimer()
  })
  watch(iframeRef, attachFrameWindow, { flush: 'post' })

  watch(
    () => props.appId,
    (_next, prev) => {
      if (prev) releaseApp(prev)
    }
  )

  /**
   * Закрытие миниаппы = конец доступа: снимаем окно и соединение, гасим
   * session-гранты и убираем каталожную регистрацию, иначе её origin продолжает
   * резолвиться и любое окно этого хоста считается «своим» (S48).
   */
  function releaseApp(appId: string) {
    miniAppsBridge.unregisterApp(appId)
    usePermissionsStore().clearSessionGrants(appId)
    appsStore.dropSession(appId)
  }

  /** Подпись лепестка видна первые секунды: так находят, как выйти. */
  const HINT_MS = 4000
  const showHint = ref(true)
  let hintTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    showHint.value = false
    hintTimer = null
  }, HINT_MS)

  /**
   * Обратно — туда, откуда открыли (каталог, лента, профиль); открыли по ссылке
   * или из другого мини-приложения — на ленту.
   */
  function leave(): void {
    const back = (window.history.state as { back?: unknown } | null)?.back
    if (typeof back === 'string' && !back.startsWith('/app/')) router.back()
    else void router.push('/')
  }

  const askClose = () => {
    // Приложения нет, оно не открылось или заблокировано — терять в нём нечего.
    if (!app.value || mediaBlocked.value || broken.value) {
      leave()
      return
    }
    dialogs.confirm({
      title: t('miniapps.closeConfirmTitle', { name: app.value.manifest.name }),
      content: t('miniapps.closeConfirmContent'),
      okText: t('miniapps.close'),
      cancelText: t('miniapps.stay'),
      danger: true,
      centered: true,
      onOk: leave,
    })
  }

  onBeforeUnmount(() => {
    if (hintTimer) clearTimeout(hintTimer)
    document.body.classList.remove(BODY_CLASS)
    onIframeLifecycleEvent.delete(onIframeEvent)
    clearLoadTimer()
    releaseApp(props.appId)
  })
  return {
    t,
    app,
    mediaBlocked,
    attempt,
    iframeStatus,
    broken,
    loaderText,
    iframeSrc,
    frameKey,
    iframeAllow,
    onIframeLoad,
    onIframeError,
    showHint,
    leave,
    askClose,
  }
}

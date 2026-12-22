import { useTemplateRef, computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppsStore } from '@/mini-apps/store/apps-store'
import { usePermissionsStore } from '@/mini-apps/store/permissions-store'
import { miniAppsBridge } from '@/mini-apps/core/bridge'
import { appBaseUrl } from '@/mini-apps/core/origin-guard'
import { onIframeLifecycleEvent } from '@/mini-apps/core/use-mini-app-bridge'
import { useTorMedia } from '@/composables/use-tor-media'

export function useMiniAppFrame(props: { appId: string; resolving?: boolean; innerPath?: string }) {
  const { t } = useI18n()
  const appsStore = useAppsStore()

  const app = computed(() => (props.resolving ? undefined : appsStore.byId(props.appId)))
  const { mediaBlocked, wantsTor } = useTorMedia()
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

  const routeEpoch = ref(0)
  const frameKey = computed(() =>
    JSON.stringify([props.appId, iframeSrc.value, attempt.value, routeEpoch.value])
  )

  const iframeAllow = computed(() => {
    if (!app.value) return ''
    const map: Record<string, string> = {
      mobilecamera: 'camera',
      geolocation: 'geolocation',
      notifications: 'notifications',
    }
    const granted = app.value.grantedPermissions ?? []
    const permissions = usePermissionsStore()
    const current = app.value
    const features = granted
      .filter(
        (p) =>
          map[p] &&
          permissions.isGrantedForApp(current, p) &&
          !(wantsTor.value && p === 'geolocation')
      )
      .map((p) => map[p])
    if (wantsTor.value) features.push("geolocation 'none'")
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
    if (mediaBlocked.value) return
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

  onMounted(() => {
    if (app.value && !mediaBlocked.value) armLoadTimer()
    attachFrameWindow()
  })

  // При смене источника iframe (новое приложение / innerPath) — перезапускаем
  // таймер и заново привязываем окно: :key пересоздаёт элемент.
  // Закрыть доступ до следующего сообщения SDK, даже если Ready придет в том же кадре.
  watch(
    [mediaBlocked, wantsTor],
    () => {
      miniAppsBridge.unregisterApp(props.appId)
      usePermissionsStore().clearSessionGrants(props.appId)
      routeEpoch.value++
    },
    { flush: 'sync' }
  )
  watch(frameKey, () => {
    miniAppsBridge.unregisterApp(props.appId)
    iframeStatus.value = 'pending'
    clearLoadTimer()
    if (!mediaBlocked.value && app.value) armLoadTimer()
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

  onBeforeUnmount(() => {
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
  }
}

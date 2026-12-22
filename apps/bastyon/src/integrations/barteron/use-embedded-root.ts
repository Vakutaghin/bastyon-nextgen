import { useAuthStore } from '@/blockchain/store/auth-store'
import { canRecoverOnWeb } from './recovery'
import { closingKey, formGuardKey } from '@/features/mini-apps/use-mini-app-shell'
import { barteron } from '@nextgen/barteron/identity'
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onErrorCaptured,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  type Component,
} from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'

export function useEmbeddedRoot(emit: {
  (event: 'close'): void
  (event: 'web'): void
  (event: 'broken', value: boolean): void
}) {
  const { t } = useI18n()
  const section = useTemplateRef<{ $el: HTMLElement }>('section')
  const root = computed(() => section.value?.$el)
  const component = shallowRef<Component>()
  const error = ref('')
  const loading = ref(true)
  // Only a failed initial import is eligible. A running market may have a
  // form or a transaction in progress even after an error in a child view.
  const auth = useAuthStore()
  const canOpenWeb = ref(false)
  let started = false
  function openWeb() {
    if (!alive || !canOpenWeb.value) return
    canOpenWeb.value = canRecoverOnWeb(auth.getUserAddress)
    if (canOpenWeb.value) emit('web')
  }
  let alive = true
  let observer: ResizeObserver | undefined
  const viewport = window.visualViewport
  let exitButton: Element | null = null

  function fail(reason: unknown) {
    if (!alive) return
    component.value = undefined
    error.value = !navigator.onLine
      ? 'miniapps.marketOffline'
      : /import|chunk|locale_unavailable|preload/i.test(String(reason))
        ? 'miniapps.marketVersion'
        : 'miniapps.loadFailed'
    emit('broken', true)
  }
  onErrorCaptured((reason) => {
    fail(reason)
    return false
  })
  async function retry() {
    const retryImport = !!error.value && !started
    canOpenWeb.value = false
    loading.value = true
    error.value = ''
    emit('broken', false)
    try {
      // Keep the literal build flag here so Vite omits both imports from iframe builds.
      if (import.meta.env.VITE_BARTERON_MODE === 'embedded') {
        // WebKit can remember a failed import even after a page reload.
        // Use a distinct, statically bundled entry for an explicit retry.
        const module = retryImport
          ? await import('./market.vue?retry')
          : await import('./market.vue')
        started = true
        if (alive) component.value = module.default
      }
    } catch (reason) {
      fail(reason)
      canOpenWeb.value = !started && canRecoverOnWeb(auth.getUserAddress)
    }
  }
  function measure() {
    const node = root.value
    if (!node) return
    const button = document.querySelector('[data-testid="miniapp-close"]')?.getBoundingClientRect()
    if (button) {
      const width = node.getBoundingClientRect().right - button.left
      node.style.setProperty('--host-corner', Math.ceil(width + 8) + 'px')
      node.style.setProperty('--host-button-bottom', Math.ceil(button.bottom + 4) + 'px')
    }
    const height =
      viewport && viewport.scale === 1
        ? window.innerHeight - viewport.height - viewport.offsetTop
        : 0
    node.style.setProperty('--keyboard-height', Math.max(0, height) + 'px')
  }
  function dismissLayer() {
    const layers = root.value?.querySelectorAll<HTMLElement>('[role="dialog"],.ui-popover')
    const top = layers?.[layers.length - 1]
    if (!top) return false
    top.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    return true
  }
  const closing = inject(closingKey, ref(false))
  const guard = inject(formGuardKey)
  const back = () => {
    const from = window.history.state?.position
    // Vue Router updates browser state before a pop, but after a push.
    return closing.value || from === previous || !dismissLayer()
  }
  let previous = window.history.state?.position
  const router = useRouter()
  const stop = router.afterEach((_to, _from, failure) => {
    if (!failure) previous = window.history.state?.position
  })
  const protect = async () => {
    if (!back()) return false
    if (!guard?.value?.dirty()) return true
    const proceed = await guard.value.confirm()
    if (!proceed) closing.value = false
    return proceed
  }
  onBeforeRouteUpdate((to, from) =>
    to.path === from.path && to.query.copy === from.query.copy ? back() : protect()
  )
  onBeforeRouteLeave(protect)
  function escape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || !event.isTrusted) return
    if ([...document.querySelectorAll('[role="dialog"]')].some((el) => !root.value?.contains(el)))
      return
    if (!dismissLayer()) emit('close')
  }
  onMounted(() => {
    root.value?.focus()
    const button = (exitButton = document.querySelector('[data-testid="miniapp-close"]'))
    observer = new ResizeObserver(measure)
    if (button) observer.observe(button)
    if (root.value) observer.observe(root.value)
    button?.addEventListener('transitionend', measure)
    viewport?.addEventListener('resize', measure)
    window.addEventListener('keydown', escape)
    measure()
    void retry()
  })
  onBeforeUnmount(() => {
    stop()
    void nextTick(() => {
      if (router.currentRoute.value.name === 'mini-app') return
      const selector =
        router.currentRoute.value.path === '/miniapps'
          ? `[data-app-name="${barteron.name}"]`
          : `button[title="${barteron.name}"]`
      const focus = () => {
        const trigger = document.querySelector<HTMLElement>(selector)
        if (trigger) trigger.focus({ preventScroll: true })
        return !!trigger
      }
      if (focus() || !document.querySelector('#app')) return
      const observer = new MutationObserver(() => {
        if (focus()) {
          observer.disconnect()
          clearTimeout(timeout)
        }
      })
      observer.observe(document.querySelector('#app')!, { childList: true, subtree: true })
      const timeout = setTimeout(() => observer.disconnect(), 1500)
    })
    alive = false
    observer?.disconnect()
    exitButton?.removeEventListener('transitionend', measure)
    viewport?.removeEventListener('resize', measure)
    window.removeEventListener('keydown', escape)
  })
  return { root, component, error, loading, retry, canOpenWeb, openWeb, t }
}

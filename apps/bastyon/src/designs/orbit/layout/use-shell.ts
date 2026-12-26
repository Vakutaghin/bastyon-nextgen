import {
  inject,
  provide,
  type InjectionKey,
  computed,
  onMounted,
  onScopeDispose,
  ref,
  watch,
} from 'vue'
import { useRoute } from 'vue-router'
import { useViewport } from '@/composables/use-viewport'
import { useHeaderAutohide } from '@/composables/use-header-autohide'
import { isTextField } from '@/composables/use-soft-keyboard'
import { useElementRef } from '@/services/layers/trigger'
import { topLayer } from '@/services/layer-stack'
import { useScrollToTop } from '@/composables/use-scroll-to-top'
import { useHistoryNav } from '@/composables/use-history-nav'
import type { Command } from './navigation'

export const fullClientKey: InjectionKey<boolean> = Symbol('orbit-full-client')

function createPanels() {
  return { slim: ref(false), hidden: ref(false) }
}
const panelsKey: InjectionKey<ReturnType<typeof createPanels>> = Symbol('orbit-panels')

// Настройки колонок живут до закрытия оболочки. Выдвижные окна принадлежат странице.
export function providePanels() {
  provide(panelsKey, createPanels())
}

export function useShell(command: (id: Command) => void) {
  const route = useRoute()
  const {
    shell,
    hasDrawerMenu: drawer,
    canShowRightSidebar: wide,
    isMobileOrTablet: mobile,
  } = useViewport()
  const { el: bar, setRef: setBar } = useElementRef()
  const panel = ref<'navigation' | 'recommendations' | 'account' | 'search' | null>(null)
  const { slim, hidden } = inject(panelsKey, createPanels, true)
  const docked = computed(() => wide.value && !hidden.value)
  const { canBack, canForward, go } = useHistoryNav()
  const { visible, hovered, onPointerEnter, goUp } = useScrollToTop()
  useHeaderAutohide(
    () => bar.value,
    computed(() => shell.value === 'compact')
  )
  function close() {
    panel.value = null
  }
  watch(drawer, () => {
    if (panel.value === 'navigation') close()
  })
  watch(wide, () => {
    if (panel.value === 'recommendations') close()
  })
  watch(() => route.fullPath, close)
  function select(id: Command) {
    if (id === 'search') {
      panel.value = 'search'
      return
    }
    if (id !== 'update') close()
    command(id)
  }
  function toggleRight() {
    if (wide.value) hidden.value = !hidden.value
    else panel.value = 'recommendations'
  }
  function shortcut(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.repeat ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.key !== '/' ||
      topLayer() ||
      isTextField(document.activeElement) ||
      bar.value?.closest('[inert]')
    )
      return
    event.preventDefault()
    select('search')
  }
  onMounted(() => {
    document.addEventListener('keydown', shortcut)
  })
  onScopeDispose(() => document.removeEventListener('keydown', shortcut))
  return {
    shell,
    drawer,
    mobile,
    slim,
    panel,
    setBar,
    docked,
    select,
    toggleRight,
    close,
    canBack,
    canForward,
    go,
    visible,
    hovered,
    onPointerEnter,
    goUp,
  }
}

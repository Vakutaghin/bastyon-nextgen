import { onScopeDispose, ref, watch } from 'vue'
import { useFloatingPanel } from '@/services/layers/use-floating-panel'
import { useElementRef } from '@/services/layers/trigger'
import { topLayer } from '@/services/layer-stack'

export interface MenuItem {
  id: string
  label: string
  disabled?: boolean
  checked?: boolean
}

export function useMenu() {
  const open = ref(false)
  const { el: trigger, setRef: setTrigger } = useElementRef()
  const { el: panel, setRef: setPanel } = useElementRef()
  const { layer } = useFloatingPanel({
    open,
    kind: 'dropdown',
    trigger: () => trigger.value,
    panel: () => panel.value,
    floating: () => ({ placement: 'bottomRight', offset: 8, verticalOnly: true }),
    onDismiss: (reason) => close(reason !== 'outside'),
  })

  function close(restore = true) {
    open.value = false
    if (restore) trigger.value?.focus({ preventScroll: true })
  }

  function outside(event: Event) {
    const current = layer.value
    if (current && current === topLayer() && !current.contains(event.target as Node)) close(false)
  }

  function move(key: string) {
    const buttons = Array.from(
      panel.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []
    )
    const current = buttons.findIndex((item) => item === document.activeElement)
    const n = buttons.length
    if (!n) return
    const next = {
      Home: 0,
      End: n - 1,
      ArrowUp: (current + n - 1) % n,
      ArrowDown: (current + 1) % n,
    }
    buttons[next[key as keyof typeof next]]?.focus()
  }

  let firstKey = 'Home'
  function show(key = 'Home') {
    firstKey = key
    open.value = true
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Tab') {
      close()
      return
    }
    if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
      e.preventDefault()
      move(e.key)
    }
  }

  let frame = 0
  function cleanup() {
    cancelAnimationFrame(frame)
    document.removeEventListener('focusin', outside, true)
  }
  watch(
    open,
    (visible) => {
      cleanup()
      if (!visible) return
      document.addEventListener('focusin', outside, true)
      // floating-ui скрывает панель до первого расчета ее положения.
      frame = requestAnimationFrame(() => {
        if (layer.value !== topLayer()) return
        panel.value?.focus({ preventScroll: true })
        move(firstKey)
      })
    },
    { flush: 'post' }
  )
  onScopeDispose(cleanup)
  return { open, setTrigger, setPanel, show, close, onKey }
}

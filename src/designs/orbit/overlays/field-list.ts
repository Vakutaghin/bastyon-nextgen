import type { Directive } from 'vue'
import { anchorFloating } from '@/services/layers/floating'

interface FieldListOptions {
  anchor: HTMLElement | null
  active?: number
  dismiss?: () => void
}

const releases = new WeakMap<HTMLElement, () => void>()

// Подсказки остаются в DOM формы. Фокус и клавиши принадлежат полю,
// а нажатие на соседний элемент должно сработать с первого раза.
function attach(panel: HTMLElement, { anchor, dismiss }: FieldListOptions) {
  releases.get(panel)?.()
  if (!anchor) return
  const stop = anchorFloating(anchor, panel, {
    placement: 'bottomLeft',
    matchWidth: 'exact',
    inPlace: true,
  })
  function outside(event: Event) {
    const target = event.target as Node
    if (!panel.contains(target) && !anchor?.contains(target)) dismiss?.()
  }
  if (dismiss) {
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
  }
  releases.set(panel, () => {
    stop()
    document.removeEventListener('pointerdown', outside, true)
    document.removeEventListener('focusin', outside, true)
    releases.delete(panel)
  })
}

export const vFieldList: Directive<HTMLElement, FieldListOptions> = {
  mounted(panel, { value }) {
    attach(panel, value)
  },
  updated(panel, { value, oldValue }) {
    if (value.anchor !== oldValue?.anchor || value.dismiss !== oldValue?.dismiss)
      attach(panel, value)
    if (value.active === undefined || value.active === oldValue?.active) return
    if (value.active < 0) panel.scrollTop = 0
    else panel.children[value.active]?.scrollIntoView({ block: 'nearest' })
  },
  beforeUnmount(panel) {
    releases.get(panel)?.()
  },
}

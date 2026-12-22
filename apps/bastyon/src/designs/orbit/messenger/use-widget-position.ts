import { computed, ref, watchEffect, type Ref } from 'vue'
import { useWidgetSize } from '@/features/messenger/list/use-widget-size'

export function useWidgetPosition(panel: Ref<HTMLElement | null>, full: Ref<boolean>) {
  const { size, startResize, resizeByKey, resetSize } = useWidgetSize({ width: 432, height: 672 })
  const offset = ref({ x: 0, y: 0 })
  const available = ref({ width: 0, height: 0 })
  const bounds = computed(() => ({
    x: Math.max(0, available.value.width - size.value.width),
    y: Math.max(0, available.value.height - size.value.height),
  }))
  const position = computed(() => ({
    x: Math.min(bounds.value.x, offset.value.x),
    y: Math.min(bounds.value.y, offset.value.y),
  }))
  watchEffect((cleanup) => {
    const surface = panel.value?.parentElement
    if (!surface || full.value) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        available.value = { width: entry.contentRect.width, height: entry.contentRect.height }
    })
    observer.observe(surface)
    cleanup(() => observer.disconnect())
  })
  watchEffect(() => {
    const node = panel.value
    if (!node) return
    const { style } = node
    if (full.value) {
      style.width = style.height = style.transform = ''
      return
    }
    style.width = 'min(100%, ' + size.value.width + 'px)'
    style.height = 'min(100%, ' + size.value.height + 'px)'
    style.transform = 'translate(' + -position.value.x + 'px,' + -position.value.y + 'px)'
  })
  function move(event: PointerEvent) {
    if (full.value || event.button !== 0 || (event.target as HTMLElement).closest('button,input,a'))
      return
    const header = event.currentTarget as HTMLElement
    const { x, y } = position.value
    const { x: maxX, y: maxY } = bounds.value
    header.setPointerCapture(event.pointerId)
    function drag(e: PointerEvent) {
      if (e.pointerId !== event.pointerId) return
      offset.value = {
        x: Math.max(0, Math.min(maxX, x + event.clientX - e.clientX)),
        y: Math.max(0, Math.min(maxY, y + event.clientY - e.clientY)),
      }
    }
    function stop() {
      header.removeEventListener('pointermove', drag)
      header.removeEventListener('lostpointercapture', stop)
    }
    header.addEventListener('pointermove', drag)
    header.addEventListener('lostpointercapture', stop)
  }
  function reset() {
    offset.value = { x: 0, y: 0 }
    resetSize()
  }
  return { move, startResize, resizeByKey, reset }
}

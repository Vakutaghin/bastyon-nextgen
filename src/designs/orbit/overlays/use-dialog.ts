import { toRef, watch, watchEffect } from 'vue'
import { useLayer } from '@/services/layers/use-layer'
import { useElementRef } from '@/services/layers/trigger'
import { useFocusTrap } from '@/services/layers/focus-trap'
import { useScrollLock } from '@/services/layers/scroll-lock'
import { topLayer } from '@/services/layer-stack'

export function useDialog(
  isOpen: () => boolean,
  dismiss: () => void,
  options: { keepSurface?: boolean; ignoreBack?: boolean } = {}
) {
  const open = toRef(isOpen)
  const { el: backdrop, setRef: setBackdrop } = useElementRef()
  const { el: dialog, setRef: setDialog } = useElementRef()
  // При повороте экрана мессенджер меняет режим. Его место в стеке
  // должно оставаться под уже открытыми настройками, меню и подтверждениями.
  const { zIndex, layer } = useLayer(() => !!options.keepSurface || open.value, {
    kind: options.keepSurface ? 'surface' : 'modal',
    el: () => backdrop.value,
    closeOnBack: !options.ignoreBack,
    onDismiss: () => {
      if (!backdrop.value?.closest('[inert]')) dismiss()
    },
  })
  watchEffect(() => {
    if (backdrop.value) backdrop.value.style.zIndex = open.value ? String(zIndex.value) : ''
  })
  // Мобильный браузер может сдвинуть видимую область под клавиатурой,
  // оставив высоту layout viewport прежней. Не вмешиваемся в масштабирование.
  watchEffect((cleanup) => {
    const el = backdrop.value
    const viewport = window.visualViewport
    if (!el || !viewport) return
    const position = () => {
      if (viewport.scale > 1.01) {
        el.style.removeProperty('top')
        el.style.removeProperty('height')
        return
      }
      el.style.top = viewport.offsetTop + 'px'
      el.style.height = viewport.height + 'px'
    }
    position()
    viewport.addEventListener('resize', position)
    viewport.addEventListener('scroll', position)
    cleanup(() => {
      viewport.removeEventListener('resize', position)
      viewport.removeEventListener('scroll', position)
    })
  })
  // WebKit при удалении поля из DOM может пропустить focusout. До снятия
  // окна отпускаем фокус, чтобы наблюдатель клавиатуры вернул навигацию.
  watch(open, (visible) => {
    const field = document.activeElement
    if (!visible && field instanceof HTMLElement && dialog.value?.contains(field)) field.blur()
  })
  useScrollLock(open)
  useFocusTrap(
    open,
    () => dialog.value,
    options.keepSurface
      ? {
          returnFocus: false,
          initialFocus: () =>
            layer.value === topLayer()
              ? dialog.value
              : document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null,
        }
      : {}
  )
  let startedOutside = false
  function start(event: PointerEvent) {
    startedOutside = event.target === backdrop.value && layer.value === topLayer()
  }
  function outside() {
    if (startedOutside && layer.value === topLayer()) dismiss()
    startedOutside = false
  }
  return { setBackdrop, setDialog, start, outside }
}

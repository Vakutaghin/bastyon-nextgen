import { computed, nextTick, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { bcp47 } from '@/i18n'
import { useFloating } from '@/services/layers/floating'
import { lastInputWasKeyboard, trackInputModality } from '@/services/layers/input-modality'
import { useElementRef } from '@/services/layers/trigger'
import { useLayer } from '@/services/layers/use-layer'
import type { MenuScreen } from './use-video-quality'
interface MenuOptions {
  open: boolean
  touch: boolean
  fullscreen: boolean
  screen: MenuScreen
  playerRoot?: () => HTMLElement | null
}
export function usePlayerMenu(props: MenuOptions, close: () => void) {
  const { t, locale } = useI18n()

  /** Поля меню, как у YouTube: 12px от края ролика и 13px над рядом кнопок. */
  const MENU_INSET = 12
  const MENU_GAP = 13
  const FOCUS_FRAMES = 10

  /** «Обычная» для 1×, остальное — числом, как в меню YouTube. */
  function rateLabel(rate: number): string {
    if (rate === 1) return t('videoPlayer.normalSpeed')
    return rate.toLocaleString(bcp47(locale.value))
  }

  const { el: panel, setRef: setPanel } = useElementRef()
  trackInputModality()

  const gear = (): HTMLElement | null =>
    props.playerRoot?.()?.querySelector<HTMLElement>('[data-settings-toggle]') ?? null

  /** Лист на телефоне закрывает своя подложка, меню — стек слоёв. */
  const asMenu = computed(() => props.open && !props.touch)

  // Esc, «Назад» и нажатие мимо: по ролику — без паузы, нажатие гасит маска.
  const { zIndex } = useLayer(asMenu, {
    kind: 'popover',
    el: () => panel.value,
    anchor: gear,
    onDismiss: (reason) => {
      close()
      if (reason === 'escape') gear()?.focus({ preventScroll: true })
    },
  })

  useFloating(
    () => asMenu.value && !props.fullscreen,
    () => gear()?.closest<HTMLElement>('[data-player-control]') ?? null,
    () => panel.value,
    { placement: 'topRight', offset: MENU_GAP, alignOffset: MENU_INSET }
  )

  watch(
    [panel, zIndex],
    ([el, z]) => {
      if (el && z && asMenu.value && !props.fullscreen) el.style.zIndex = String(z)
    },
    { flush: 'post' }
  )

  const menuButtons = (): HTMLElement[] => [...(panel.value?.querySelectorAll('button') ?? [])]

  // С клавиатуры: меню в конце страницы, Tab до него не дойдёт — фокус ставим
  // сами, и при смене экрана (Качество, Скорость) тоже.
  watch(
    () => [asMenu.value, props.screen] as const,
    ([isOpen], [wasOpen]) => {
      if (!isOpen || !lastInputWasKeyboard()) return
      const inMenu = panel.value?.contains(document.activeElement)
      if (wasOpen && !inMenu) return
      void nextTick(() => focusFirst())
    }
  )

  /**
   * Меню скрыто, пока не посчитано его место, и ещё кадр после: фокус не встаёт.
   * Пробуем, пока не встанет.
   */
  function focusFirst(frames = FOCUS_FRAMES): void {
    const first = menuButtons()[0]
    first?.focus({ preventScroll: true })
    if (first && document.activeElement !== first && frames > 0) {
      requestAnimationFrame(() => focusFirst(frames - 1))
    }
  }

  function onMenuKeydown(event: KeyboardEvent): void {
    if (props.touch) return
    if (event.key === 'Tab') {
      event.preventDefault()
      close()
      gear()?.focus({ preventScroll: true })
      return
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    const buttons = menuButtons()
    const at = buttons.indexOf(document.activeElement as HTMLElement)
    event.preventDefault()
    buttons[(at + step + buttons.length) % buttons.length]?.focus({ preventScroll: true })
  }
  return { rateLabel, setPanel, onMenuKeydown }
}

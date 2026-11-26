import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

/**
 * Панель ввода уже этого — узкая (телефон, маленькое окно чата): тогда, пока
 * в поле есть текст, кнопка голосового ввода прячется, и тексту достаётся её
 * место. У клавиатуры телефона свой микрофон.
 */
export const NARROW_INPUT_PX = 560

type ElementRef = Ref<HTMLElement | { $el?: HTMLElement } | null>

/** Узкая ли панель ввода — по её ширине, а не по ширине окна. */
export function useNarrowInput(bar: ElementRef, limit = NARROW_INPUT_PX): Ref<boolean> {
  const narrow = ref(false)
  let observer: ResizeObserver | null = null

  const elementOf = (value: HTMLElement | { $el?: HTMLElement } | null): HTMLElement | null =>
    value instanceof HTMLElement ? value : (value?.$el ?? null)

  function measure(el: HTMLElement): void {
    const width = el.getBoundingClientRect().width
    // Скрыта (v-show, пока выделяют сообщения) — ширины нет, прежнее значение верно.
    if (width > 0) narrow.value = width < limit
  }

  watch(
    () => elementOf(bar.value),
    (el) => {
      observer?.disconnect()
      observer = null
      if (!el) return
      measure(el)
      if (typeof ResizeObserver === 'undefined') return
      observer = new ResizeObserver(() => measure(el))
      observer.observe(el)
    },
    { immediate: true, flush: 'post' }
  )

  onBeforeUnmount(() => observer?.disconnect())
  return narrow
}

import { watch, onBeforeUnmount, type Ref } from 'vue'
import { useCloseOnBack } from '@/composables/use-back-button'
export function useComposerPicker(
  inputAreaRef: Ref<HTMLElement | null>,
  showEmojiPicker: Ref<boolean>,
  focusInput: () => void
) {
  // Пикер эмодзи закрывается щелчком мимо полосы ввода и клавишей Esc, а не
  // только своей кнопкой. Esc при открытом пикере не уводит из чата.
  function barEl(): HTMLElement | null {
    const v = inputAreaRef.value as HTMLElement | { $el?: HTMLElement } | null
    if (!v) return null
    return v instanceof HTMLElement ? v : (v.$el ?? null)
  }
  function onPointerOutsideBar(e: PointerEvent): void {
    const bar = barEl()
    if (bar && !bar.contains(e.target as Node)) showEmojiPicker.value = false
  }
  function onEmojiEscape(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    showEmojiPicker.value = false
    focusInput()
  }
  function listenWhilePickerOpen(open: boolean): void {
    if (open) {
      document.addEventListener('pointerdown', onPointerOutsideBar, true)
      window.addEventListener('keydown', onEmojiEscape, true)
    } else {
      document.removeEventListener('pointerdown', onPointerOutsideBar, true)
      window.removeEventListener('keydown', onEmojiEscape, true)
    }
  }
  watch(showEmojiPicker, listenWhilePickerOpen)
  onBeforeUnmount(() => listenWhilePickerOpen(false))
  // «Назад» на Android закрывает пикер, а не чат — как Esc.
  useCloseOnBack(showEmojiPicker, () => {
    showEmojiPicker.value = false
  })
}

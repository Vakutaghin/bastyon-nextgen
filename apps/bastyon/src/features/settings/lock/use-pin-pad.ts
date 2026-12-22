import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { haptic } from '@/helpers/common/haptics'
export function usePinPad(
  props: { disabled?: boolean; keyboard?: boolean; length: number },
  emit: (event: 'complete', value: string) => void
) {
  // Клавиатура пин-кода: своя, не системная — клавиатура телефона не выезжает и
  // не закрывает поле. Набрали все цифры — complete; дальше ввод ждёт, пока
  // владелец не скажет fail() (неверно: точки вздрагивают и гаснут) или clear().
  // На компьютере цифры набираются и с клавиатуры (keyboard).

  const { t } = useI18n()

  const TOP_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const
  const ERASE = 'erase'

  const value = ref('')
  const error = ref(false)
  const shake = ref(false)
  let failTimer: ReturnType<typeof setTimeout> | null = null

  function press(key: string): void {
    if (props.disabled) return
    if (error.value) resetError()
    // Код набран и проверяется: до fail() или clear() клавиши молчат, даже «Стереть».
    else if (value.value.length >= props.length) return
    if (key === ERASE) {
      value.value = value.value.slice(0, -1)
      return
    }
    value.value += key
    if (value.value.length === props.length) emit('complete', value.value)
  }

  function resetError(): void {
    if (failTimer) clearTimeout(failTimer)
    failTimer = null
    error.value = false
    value.value = ''
  }

  /** Касание: цифра сразу, подсветка — пока палец на клавише. */
  function onPointerDown(e: PointerEvent, key: string): void {
    if (e.button !== 0 || props.disabled) return
    // Без фокуса на клавише: иначе на телефоне остаётся рамка, а Enter жмёт её снова.
    e.preventDefault()
    const el = e.currentTarget as HTMLElement
    el.classList.add('pressed')
    const release = (): void => {
      el.classList.remove('pressed')
      el.removeEventListener('pointerup', release)
      el.removeEventListener('pointerleave', release)
      el.removeEventListener('pointercancel', release)
    }
    el.addEventListener('pointerup', release)
    el.addEventListener('pointerleave', release)
    el.addEventListener('pointercancel', release)
    haptic('small')
    press(key)
  }

  /** click без мыши и пальца (detail 0) — Enter или пробел на клавише в фокусе. */
  function onKeyboardClick(e: MouseEvent, key: string): void {
    if (e.detail === 0) press(key)
  }

  function onKeydown(e: KeyboardEvent): void {
    if (!props.keyboard || e.ctrlKey || e.metaKey || e.altKey) return
    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault()
      press(e.key)
    } else if (e.key === 'Backspace') {
      e.preventDefault()
      press(ERASE)
    } else if (e.key === 'Escape' && value.value) {
      e.preventDefault()
      resetError()
    }
  }

  /** Неверный код: точки краснеют и вздрагивают, потом гаснут. */
  function fail(): void {
    error.value = true
    shake.value = true
    haptic('strong')
    if (failTimer) clearTimeout(failTimer)
    failTimer = setTimeout(resetError, 450)
  }

  function clear(): void {
    resetError()
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown)
    if (failTimer) clearTimeout(failTimer)
  })

  return { t, TOP_DIGITS, ERASE, value, error, shake, onPointerDown, onKeyboardClick, fail, clear }
}

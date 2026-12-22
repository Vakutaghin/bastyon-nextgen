/**
 * Логика компонента капчи
 */

import { ref, computed, onMounted, watch } from 'vue'
import type { CaptchaData } from '@/blockchain/api/captcha-api'
import { captchaAPI } from '@/blockchain/api/captcha-api'
import { t } from '@/i18n'

export interface CaptchaProps {
  captcha: CaptchaData | null
  reason?: string
  proxyOptions?: { proxy?: string }
}

export interface CaptchaEmits {
  (e: 'success', captcha: CaptchaData): void
  (e: 'error', error: string): void
  (e: 'redo'): void
}

/** Пауза перед показом картинки и поля — даёт отыграть анимации появления. */
const REVEAL_DELAY_MS = 300

export function useCaptcha(p: CaptchaProps, emit: CaptchaEmits) {
  /**
   * SVG-капча как data-URI для рендера через <img> (P1-4). Кодируем в base64
   * с поддержкой юникода.
   */
  const captchaImgSrc = computed<string>(() => {
    const svg = p.captcha?.img
    if (!svg) return ''
    try {
      const b64 = window.btoa(unescape(encodeURIComponent(svg)))
      return `data:image/svg+xml;base64,${b64}`
    } catch {
      return ''
    }
  })

  const busy = ref(false)
  const inputText = ref('')
  const imageShown = ref(false)
  const controlsShown = ref(false)

  const reasonText = computed(() => {
    if (!p.reason) return ''
    const reasons: Record<string, string> = {
      registration: t('accountMsg.reasonRegistration'),
      balance: t('accountMsg.reasonBalance'),
    }
    return reasons[p.reason] || p.reason
  })

  const isValid = computed(() => {
    // Валидация: минимум 4 символа, только буквы и цифры
    return /^[a-zA-Z0-9]{4,}$/.test(inputText.value)
  })

  const reveal = () => {
    setTimeout(() => {
      imageShown.value = true
      controlsShown.value = true
    }, REVEAL_DELAY_MS)
  }

  // Обработка ввода
  const handleInput = () => {
    // Валидация происходит через computed isValid
  }

  // Обработка фокуса
  const handleFocus = (event: FocusEvent) => {
    const input = event.target
    if (window.innerWidth >= 768 || !(input instanceof HTMLInputElement)) return
    setTimeout(() => {
      if (input.isConnected && input === document.activeElement)
        input.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 200)
  }

  // Отправка решения капчи
  const handleSubmit = async () => {
    if (!isValid.value || !p.captcha || busy.value) return
    busy.value = true
    try {
      // make() не бросает: код ошибки приходит в callback. Раньше ветки по
      // исключениям были мёртвыми, и после «попытки кончились» новая капча не
      // запрашивалась.
      let failure: string | null = null
      const result = await captchaAPI.make(
        inputText.value,
        (error) => {
          failure = error
        },
        p.proxyOptions
      )

      if (result?.done) {
        emit('success', result)
        return
      }
      if (failure === 'captchashots') {
        emit('error', t('accountMsg.captchaTooManyAttempts'))
        handleRedo()
        return
      }
      emit('error', t('accountMsg.captchaSolveFailed'))
    } finally {
      busy.value = false
    }
  }

  // Обновление капчи
  const handleRedo = () => {
    inputText.value = ''
    imageShown.value = false
    controlsShown.value = false

    emit('redo')
  }

  onMounted(() => {
    if (p.captcha) reveal()
  })

  // Новая капча: сбрасываем ввод и показываем заново.
  watch(
    () => p.captcha,
    (newCaptcha) => {
      if (!newCaptcha) return
      inputText.value = ''
      imageShown.value = false
      controlsShown.value = false
      reveal()
    }
  )

  return {
    busy,
    captchaImgSrc,
    inputText,
    imageShown,
    controlsShown,
    reasonText,
    isValid,
    handleInput,
    handleFocus,
    handleSubmit,
    handleRedo,
  }
}

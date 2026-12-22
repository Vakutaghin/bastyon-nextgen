import { createVNode, defineComponent, h, ref, render, type Component, type AppContext } from 'vue'
import type { CaptchaData } from '@/blockchain/api/captcha-api'
import type { ShowCaptchaOptions } from '@/services/dialog-types'

/** Капча использует контекст основного приложения, включая i18n и тему. */
export function mountCaptcha(
  CaptchaModal: Component,
  { captcha, reason, proxyOptions }: ShowCaptchaOptions,
  context: AppContext | null = null
): Promise<CaptchaData> {
  return new Promise((resolve, reject) => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const currentCaptcha = ref(captcha)
    const isOpen = ref(true)

    // Компонент отправляет update:open(false) и при успехе, и при отмене.
    // Результат определяется только завершающим событием.
    function finish(solved?: CaptchaData) {
      if (!isOpen.value) return
      isOpen.value = false
      setTimeout(
        () => {
          render(null, container)
          container.remove()
          if (solved) resolve(solved)
          else reject(new Error('Captcha cancelled'))
        },
        solved ? 200 : 300
      )
    }

    async function redo() {
      try {
        const { captchaAPI } = await import('@/blockchain/api/captcha-api')
        const next = await captchaAPI.get(undefined, true, proxyOptions)
        if (next && isOpen.value) currentCaptcha.value = next
      } catch (error) {
        console.error('Failed to refresh captcha:', error)
      }
    }

    const Host = defineComponent({
      setup: () => () =>
        h(CaptchaModal, {
          open: isOpen.value,
          captcha: currentCaptcha.value,
          reason,
          proxyOptions,
          onSuccess: finish,
          onCancel: () => finish(),
          onRedo: redo,
        }),
    })
    const vnode = createVNode(Host)
    vnode.appContext = context
    try {
      render(vnode, container)
    } catch (error) {
      container.remove()
      reject(error)
    }
  })
}

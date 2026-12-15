import type { AppContext } from 'vue'
import type { ShowCaptchaOptions } from '@/services/dialog-types'
import { mountCaptcha } from '@/features/auth/captcha-host'
import CaptchaModal from './captcha-modal.vue'
export function showCaptchaModal(options: ShowCaptchaOptions, context: AppContext | null = null) {
  return mountCaptcha(CaptchaModal, options, context)
}

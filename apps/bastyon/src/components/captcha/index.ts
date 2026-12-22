export { default as Captcha } from './captcha.vue'
export { default as CaptchaModal } from './captcha-modal.vue'
export { showCaptchaModal } from '@/services/dialogs'
export type { ShowCaptchaOptions } from '@/services/dialog-types'
export type { CaptchaModalProps, CaptchaModalEmits } from './captcha-modal'
// Типы CaptchaProps и CaptchaEmits экспортируются напрямую из captcha.ts

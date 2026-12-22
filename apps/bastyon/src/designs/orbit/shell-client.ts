import type { AppContext } from 'vue'
import type { DesignDialogs } from '@/services/dialog-types'
import { mountCaptcha } from '@/features/auth/captcha-host'
import Captcha from './auth/captcha.vue'
import { orbitDialogs } from './overlays/dialogs'
import './theme.css'

export { default as AppLayout } from './auth/client.vue'
export { default as AppOverlays } from './overlays/service-dialogs.vue'
export { default as ToastHost } from './overlays/orbit-toasts.vue'
export { default as VaultUnlockModal } from './auth/vault.vue'
export { default as AppLockScreen } from './settings/lock-screen.vue'
export { default as AppLockConfirmModal } from './settings/lock-confirm.vue'
export { SC_FramedNotice, SC_FramedLink } from './layout/framed-notice.styled'

export function createDialogs(context: AppContext): DesignDialogs {
  return { ...orbitDialogs, showCaptchaModal: (options) => mountCaptcha(Captcha, options, context) }
}

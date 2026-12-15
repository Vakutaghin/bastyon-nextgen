import type { AppContext } from 'vue'
import type { DesignDialogs } from '@/services/dialog-types'
import {
  confirm,
  error,
  info,
  setDialogAppContext,
  success,
  warning,
} from '@/components/modal/dialogs'
import { showCaptchaModal } from '@/components/captcha/captcha-modal-utils'

export function classicDialogs(context: AppContext): DesignDialogs {
  setDialogAppContext(context)
  return {
    confirm,
    error,
    info,
    success,
    warning,
    showCaptchaModal: (options) => showCaptchaModal(options, context),
  }
}

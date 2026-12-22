import type { DesignDialogs, DialogKind, DialogOptions, ShowCaptchaOptions } from './dialog-types'

let installed: DesignDialogs | undefined

// Один набор окон на весь срок жизни приложения. Без него нельзя подтверждать операции.
export function installDialogs(implementation: DesignDialogs): void {
  if (installed) throw new Error('Dialogs already installed')
  installed = implementation
}

function current(): DesignDialogs {
  if (!installed) throw new Error('Dialogs not installed')
  return installed
}

const open = (kind: DialogKind) => (options: DialogOptions) => current()[kind](options)

export const dialogs = {
  confirm: open('confirm'),
  info: open('info'),
  success: open('success'),
  error: open('error'),
  warning: open('warning'),
}

export async function showCaptchaModal(options: ShowCaptchaOptions) {
  return current().showCaptchaModal(options)
}

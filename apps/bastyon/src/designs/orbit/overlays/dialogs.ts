import { shallowRef } from 'vue'
import type { DesignDialogs, DialogKind, DialogOptions } from '@/services/dialog-types'

interface Entry {
  id: number
  kind: DialogKind
  options: DialogOptions
}
let nextId = 0
export const pendingDialogs = shallowRef<Entry[]>([])

export function dismissDialog(id: number) {
  const entry = pendingDialogs.value.find((item) => item.id === id)
  if (!entry) return
  pendingDialogs.value = pendingDialogs.value.filter((item) => item !== entry)
  entry.options.afterClose?.()
}

function open(kind: DialogKind) {
  return (options: DialogOptions) => {
    const id = ++nextId
    pendingDialogs.value = [...pendingDialogs.value, { id, kind, options }]
    return {
      update(patch: Partial<DialogOptions>) {
        pendingDialogs.value = pendingDialogs.value.map((item) =>
          item.id === id ? { ...item, options: { ...item.options, ...patch } } : item
        )
      },
      destroy: () => dismissDialog(id),
    }
  }
}

// Витрина не восстанавливает аккаунт. Полный клиент подключает капчу в shell.ts.
export const orbitDialogs: DesignDialogs = {
  confirm: open('confirm'),
  info: open('info'),
  success: open('success'),
  warning: open('warning'),
  error: open('error'),
  showCaptchaModal: () => Promise.reject(new Error('captcha_unavailable')),
}

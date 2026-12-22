import { getCurrentScope, onScopeDispose } from 'vue'

// Смена дизайна перезагружает весь документ. Проверяем живое состояние форм
// только при запросе и подтверждении, без копирования содержимого полей.
const checks = new Set<() => boolean>()
let pending = 0

export function preventReloadWhile(check: () => boolean) {
  if (!getCurrentScope()) return
  checks.add(check)
  onScopeDispose(() => checks.delete(check))
}

// Запись черновика или отправка вложения может пережить закрытие формы.
export async function protectOperation<T>(task: Promise<T>): Promise<T> {
  pending++
  try {
    return await task
  } finally {
    pending--
  }
}

export function reloadBlockReason(): 'operation' | 'form' | undefined {
  if (pending) return 'operation'
  for (const check of checks) if (check()) return 'form'
}

export function reloadBlocked(): boolean {
  return !!reloadBlockReason()
}

import { getActivePinia } from 'pinia'
import { MESSENGER_DIALOGS_PREFIX } from '@/blockchain/constants/storage'

/**
 * Настройка «Хранить расшифрованные сообщения» (стор `appPreferences`). Читаем
 * состояние pinia, а не сам стор: сервис не тянет за собой базу настроек.
 * Стор ещё не создан — значение по умолчанию, хранить.
 */
export function persistEnabled(): boolean {
  const state = getActivePinia()?.state.value.appPreferences as
    | { loaded?: boolean; storeDecryptedMessages?: boolean }
    | undefined
  return state?.loaded !== false && state?.storeDecryptedMessages !== false
}

export function clearDialogSnapshots() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i)
      if (key?.startsWith(MESSENGER_DIALOGS_PREFIX)) localStorage.removeItem(key)
    }
  } catch {
    /* Storage may be disabled. Reads are gated independently. */
  }
}

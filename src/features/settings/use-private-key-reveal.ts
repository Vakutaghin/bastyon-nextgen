/**
 * Раскрытие приватного ключа / сид-фразы в Settings → «Приватный ключ».
 *
 * Стейт-машина:
 *   initial            → нажатие «Показать» → confirmVisible=true
 *   confirmVisible     → «Отмена» / «Да, показать»
 *   confirm → «Да»     → loading=true → revealed=true / error toast
 *   revealed           → «Скрыть» → возврат в initial
 *
 * Хранилище: пробуем найти зашифрованную мнемонику в `ACCOUNT_STORAGE_PREFIX+address`
 * (per-account), затем — в общем legacy-ключе. Дальше — `detectPrivateKeyFormat`
 * подсказывает, как интерпретировать строку (мнемоника/hex/WIF).
 *
 * CODE_AUDIT.md §1.
 */
import { UserError, userErrorText } from '@/helpers/common/user-error'
import { ref, type Ref, watch, getCurrentScope, onScopeDispose } from 'vue'
import { useAuthStore } from '@/stores'
import { useAppLockStore } from '@/stores/app-lock-store'
import { recoverKeyPair } from '@/blockchain'
import { appToast } from '@/services/toast/app-toast'
import { t } from '@/i18n'
import { loadAccountSecret } from './load-account-secret'
import { copySecret } from '@/helpers/common/clipboard'

export interface PrivateKeyReveal {
  pkConfirmVisible: Ref<boolean>
  pkRevealed: Ref<boolean>
  pkLoading: Ref<boolean>
  pkMnemonic: Ref<string>
  pkPrivateKeyHex: Ref<string>
  pkShowConfirm: () => void
  pkCancelConfirm: () => void
  pkConfirmAndReveal: () => Promise<void>
  pkHide: () => void
  pkCopyMnemonic: () => Promise<void>
  pkCopyKey: () => Promise<void>
}

export function usePrivateKeyReveal(): PrivateKeyReveal {
  const authStore = useAuthStore()

  const pkConfirmVisible = ref(false)
  const pkMnemonic = ref('')
  const pkPrivateKeyHex = ref('')
  const pkRevealed = ref(false)
  const pkLoading = ref(false)

  let generation = 0
  const appLock = useAppLockStore()
  if (getCurrentScope()) {
    watch(
      [() => authStore.getUserAddress, () => authStore.accountEpoch, () => appLock.locked],
      pkHide,
      { flush: 'sync' }
    )
    onScopeDispose(pkHide)
  }

  function pkShowConfirm(): void {
    pkConfirmVisible.value = true
  }

  function pkCancelConfirm(): void {
    pkConfirmVisible.value = false
  }

  async function pkConfirmAndReveal(): Promise<void> {
    pkConfirmVisible.value = false
    // С замком приложения фразу показывают только тому, кто знает код.
    if (appLock.locked || pkLoading.value) return
    const id = ++generation
    const address = authStore.getUserAddress
    const current = () =>
      id === generation && address === authStore.getUserAddress && !appLock.locked
    pkLoading.value = true
    try {
      if (appLock.enabled && !(await appLock.confirm())) return
      if (!current()) return
      if (!address) throw new UserError(t('accountMsg.noActiveAccount'))

      let secret
      try {
        secret = await loadAccountSecret(address)
      } catch {
        throw new UserError(t('accountMsg.unknownDataFormat'))
      }
      if (!current()) return
      if (!secret) throw new UserError(t('accountMsg.noSavedSeedOrKey'))

      const { format, raw: trimmed } = secret
      if (format === 'mnemonic') {
        pkMnemonic.value = trimmed
        // Derive hex из мнемоники, чтобы пользователь видел оба формата.
        try {
          const { keyPair } = recoverKeyPair(trimmed)
          pkPrivateKeyHex.value = keyPair?.privateKey
            ? Buffer.isBuffer(keyPair.privateKey)
              ? keyPair.privateKey.toString('hex')
              : String(keyPair.privateKey)
            : ''
        } catch {
          pkPrivateKeyHex.value = ''
        }
      } else if (format === 'hex') {
        pkMnemonic.value = ''
        pkPrivateKeyHex.value = trimmed
      } else if (format === 'wif') {
        try {
          const { keyPair } = recoverKeyPair(trimmed)
          pkMnemonic.value = ''
          pkPrivateKeyHex.value = keyPair?.privateKey
            ? Buffer.isBuffer(keyPair.privateKey)
              ? keyPair.privateKey.toString('hex')
              : String(keyPair.privateKey)
            : ''
        } catch {
          throw new UserError(t('accountMsg.keyReadFailed'))
        }
      }

      pkRevealed.value = true
    } catch (error) {
      if (!current()) return
      appToast.error({
        message: userErrorText(error, t('accountMsg.keyLoadFailed')),
      })
    } finally {
      if (id === generation) pkLoading.value = false
    }
  }

  function pkHide(): void {
    generation++
    pkLoading.value = false
    pkRevealed.value = false
    pkMnemonic.value = ''
    pkPrivateKeyHex.value = ''
    pkConfirmVisible.value = false
  }

  async function pkCopyMnemonic(): Promise<void> {
    if (!pkMnemonic.value) return
    if (await copySecret(pkMnemonic.value)) {
      appToast.success({ message: t('accountMsg.seedCopied') })
    }
  }

  async function pkCopyKey(): Promise<void> {
    if (!pkPrivateKeyHex.value) return
    if (await copySecret(pkPrivateKeyHex.value)) {
      appToast.success({ message: t('accountMsg.privateKeyCopied') })
    }
  }

  return {
    pkConfirmVisible,
    pkRevealed,
    pkLoading,
    pkMnemonic,
    pkPrivateKeyHex,
    pkShowConfirm,
    pkCancelConfirm,
    pkConfirmAndReveal,
    pkHide,
    pkCopyMnemonic,
    pkCopyKey,
  }
}

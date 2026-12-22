import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { recoverKeyPair, detectPrivateKeyFormat } from '@/blockchain'
import { copySecret } from '@/helpers/common/clipboard'
import { appToast } from '@/services/toast/app-toast'
export function useMnemonic(
  props: { open?: boolean; mnemonic?: string; privateKeyHex?: string },
  emit: { (e: 'update:open', value: boolean): void; (e: 'close'): void }
) {
  const { t } = useI18n()

  const derivedPrivateKeyHex = ref('')

  const isOpen = computed<boolean>({
    get: () => props.open ?? false,
    set: (value) => emit('update:open', value),
  })

  /** Только валидная сид-фраза (12/24 слова из словаря); иначе пусто. */
  const formattedMnemonic = computed<string>(() => {
    const raw = (props.mnemonic || '').trim()
    if (!raw) return ''
    return detectPrivateKeyFormat(raw) === 'mnemonic' ? raw : ''
  })

  const displayPrivateKeyHex = computed<string>(() => {
    const explicit = (props.privateKeyHex || '').trim()
    if (explicit) return explicit
    return derivedPrivateKeyHex.value
  })

  const hasMnemonic = computed<boolean>(() => formattedMnemonic.value.length > 0)
  const hasPrivateKey = computed<boolean>(() => displayPrivateKeyHex.value.length > 0)

  function derivePrivateKeyFromMnemonic(): void {
    const m = formattedMnemonic.value
    if (!m) return
    try {
      const { keyPair } = recoverKeyPair(m)
      if (keyPair?.privateKey) {
        derivedPrivateKeyHex.value = Buffer.isBuffer(keyPair.privateKey)
          ? keyPair.privateKey.toString('hex')
          : String(keyPair.privateKey)
      }
    } catch {
      derivedPrivateKeyHex.value = ''
    }
  }

  watch(
    () => props.open,
    (newValue) => {
      if (!newValue) {
        derivedPrivateKeyHex.value = ''
      } else if (formattedMnemonic.value && !props.privateKeyHex?.trim()) {
        derivePrivateKeyFromMnemonic()
      }
    }
  )

  watch(
    () => props.mnemonic,
    (newMnemonic) => {
      if (!newMnemonic || !newMnemonic.trim()) return
      if ((props.privateKeyHex || '').trim()) return
      derivePrivateKeyFromMnemonic()
    },
    { immediate: true }
  )

  async function copyMnemonic(): Promise<void> {
    if (!formattedMnemonic.value) return
    const ok = await copySecret(formattedMnemonic.value)
    if (ok) appToast.success({ message: t('auth.seedCopied') })
  }

  async function copyPrivateKey(): Promise<void> {
    if (!displayPrivateKeyHex.value) return
    const ok = await copySecret(displayPrivateKeyHex.value)
    if (ok) appToast.success({ message: t('auth.keyCopied') })
  }

  function handleClose(): void {
    emit('close')
    emit('update:open', false)
  }

  function handleOk(): void {
    handleClose()
  }
  return {
    t,
    isOpen,
    formattedMnemonic,
    displayPrivateKeyHex,
    hasMnemonic,
    hasPrivateKey,
    copyMnemonic,
    copyPrivateKey,
    handleClose,
    handleOk,
  }
}

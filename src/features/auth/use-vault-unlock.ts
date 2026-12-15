import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { useModalStore } from '@/stores/modal-store'
import {
  submitUnlockPassphrase,
  requestUnlockReset,
  dismissUnlockReset,
  getUnlockAttemptState,
} from '@/blockchain/storage/vault/vault-unlock'
import { dialogs } from '@/services/dialogs'
export function useVaultUnlock() {
  const { t } = useI18n()
  const modalStore = useModalStore()
  const isReset = computed(() => modalStore.vaultUnlock.phase === 'reset')

  const pw = ref('')
  const error = ref('')
  const submitting = ref(false)
  const cooldownUntil = ref(0)
  const nowTs = ref(Date.now())

  let timer: ReturnType<typeof setInterval> | null = null

  const cooldownLeft = computed(() =>
    Math.max(0, Math.ceil((cooldownUntil.value - nowTs.value) / 1000))
  )

  function startTimer(): void {
    if (timer) return
    timer = setInterval(() => {
      nowTs.value = Date.now()
    }, 1000)
  }
  function stopTimer(): void {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  }

  // Модалка открывается мостом vault-unlock. При открытии поднимаем сохранённый
  // (переживший перезагрузку) cooldown троттлинга.
  watch(
    () => modalStore.vaultUnlock.isOpen,
    (open) => {
      if (open) {
        pw.value = ''
        error.value = ''
        nowTs.value = Date.now()
        cooldownUntil.value = getUnlockAttemptState().cooldownUntil
        startTimer()
      } else {
        stopTimer()
      }
    },
    { immediate: true }
  )

  onBeforeUnmount(stopTimer)

  async function onSubmit(): Promise<void> {
    if (submitting.value || cooldownLeft.value > 0 || !pw.value) return
    submitting.value = true
    error.value = ''
    try {
      const res = await submitUnlockPassphrase(pw.value)
      if (!res.ok) {
        error.value = t('vault.wrongPassphrase')
        cooldownUntil.value = res.cooldownUntil
        nowTs.value = Date.now()
      }
      // Успех: vault-unlock закрывает модалку через мост (isOpen → false).
    } finally {
      // Пароль не держим в состоянии после попытки — ни при ошибке, ни при
      // успехе: раньше он жил в ref до следующего открытия модалки (N6).
      pw.value = ''
      submitting.value = false
    }
  }

  function onLater(): void {
    dismissUnlockReset()
  }

  function onForgot(): void {
    dialogs.confirm({
      title: t('vault.resetConfirmTitle'),
      content: t('vault.resetConfirmBody'),
      okText: t('vault.resetConfirmYes'),
      danger: true,
      cancelText: t('vault.cancel'),
      onOk: () => {
        requestUnlockReset()
      },
    })
  }
  return {
    t,
    modalStore,
    isReset,
    pw,
    error,
    submitting,
    cooldownLeft,
    onSubmit,
    onLater,
    onForgot,
  }
}

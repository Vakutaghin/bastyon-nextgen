import { watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackupVerification } from './use-backup-verification'
export function useBackupCheckModal(
  props: { open: boolean },
  emit: { (event: 'verified'): void; (event: 'cancel'): void }
) {
  const { t } = useI18n()
  const {
    kind,
    positions,
    answers,
    loading,
    error,
    canSubmit,
    keyTailChars,
    start,
    submit,
    dispose,
  } = useBackupVerification()

  watch(
    () => props.open,
    async (open) => {
      if (!open) {
        dispose()
        return
      }
      // Секрета нет / не читается — ошибка остаётся в модалке (кнопка «Проверить»
      // заблокирована: полей для ввода нет), закрыть можно «Отменой».
      await start()
    },
    { immediate: true }
  )

  function onSubmit(): void {
    if (!canSubmit.value || loading.value) return
    if (submit()) emit('verified')
  }

  function onCancel(): void {
    emit('cancel')
  }
  return {
    t,
    kind,
    positions,
    answers,
    loading,
    error,
    canSubmit,
    keyTailChars,
    onSubmit,
    onCancel,
  }
}

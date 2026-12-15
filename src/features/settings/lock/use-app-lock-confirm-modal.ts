import { useTemplateRef, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppLockStore } from '@/stores/app-lock-store'
import { useCloseOnBack } from '@/composables/use-back-button'
import { patternToCode } from '@/helpers/app-lock/app-lock-config'
import { useCodeEntry, type CodeInput } from '@/features/settings/lock/use-code-entry'
export function useAppLockConfirmModal() {
  const { t } = useI18n()
  const appLock = useAppLockStore()
  const inputRef = useTemplateRef<CodeInput>('inputRef')

  const title = computed(() =>
    appLock.kind === 'pattern' ? t('appLock.drawPattern') : t('appLock.enterPin')
  )

  const entry = useCodeEntry({
    kind: () => appLock.kind,
    submit: (code) => appLock.checkCode(code),
  })

  watch(
    () => appLock.confirmOpen,
    (open) => {
      if (open) entry.reset()
    }
  )

  useCloseOnBack(
    () => appLock.confirmOpen,
    () => appLock.finishConfirm(false)
  )

  async function onCode(code: string): Promise<void> {
    if (await entry.enter(code, inputRef.value)) appLock.finishConfirm(true)
  }
  return { t, appLock, title, entry, onCode, patternToCode }
}

import { useTemplateRef, computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppLockStore } from '@/stores/app-lock-store'
import {
  PATTERN_MIN_DOTS,
  PIN_LENGTHS,
  patternToCode,
  type LockKind,
  type PinLength,
} from '@/helpers/app-lock/app-lock-config'
import { appToast } from '@/services/toast/app-toast'
import type { CodeInput } from '@/features/settings/lock/use-code-entry'
export function useAppLockSetupModal(
  props: { open: boolean; initialKind: LockKind },
  emit: (event: 'done') => void
) {
  const { t } = useI18n()
  const appLock = useAppLockStore()

  const kind = ref<LockKind>('pin')
  const digits = ref<PinLength>(4)
  const step = ref<'create' | 'repeat'>('create')
  const error = ref('')
  const saving = ref(false)
  const inputRef = useTemplateRef<CodeInput>('inputRef')
  // Первый ввод — до повтора, не в реактивном состоянии.
  let first: string | null = null

  const kindOptions = computed(() => [
    { value: 'pin' as const, label: t('appLock.kindPin') },
    { value: 'pattern' as const, label: t('appLock.kindPattern') },
  ])
  const digitOptions = computed(() =>
    PIN_LENGTHS.map((n) => ({
      value: n,
      label: n === 4 ? t('appLock.digits4') : t('appLock.digits6'),
    }))
  )

  const prompt = computed(() => {
    if (kind.value === 'pattern') {
      return step.value === 'create' ? t('appLock.createPattern') : t('appLock.repeatPattern')
    }
    return step.value === 'create' ? t('appLock.createPin') : t('appLock.repeatPin')
  })

  function restart(): void {
    first = null
    step.value = 'create'
  }

  watch(
    () => props.open,
    (open) => {
      if (!open) {
        first = null
        return
      }
      kind.value = props.initialKind
      digits.value = appLock.kind === 'pin' ? (appLock.digits as PinLength) : 4
      error.value = ''
      restart()
    },
    { immediate: true }
  )

  watch([kind, digits], () => {
    error.value = ''
    restart()
    inputRef.value?.clear()
  })

  async function accept(code: string): Promise<void> {
    if (saving.value || !props.open || appLock.locked) return
    if (step.value === 'create') {
      first = code
      error.value = ''
      step.value = 'repeat'
      // Цифры гаснут сразу: повтор набирают без паузы. Нарисованный ключ виден
      // мгновение — видно, что он принят; новое касание сотрёт его и раньше.
      if (kind.value === 'pattern') inputRef.value?.clearAfterPreview?.()
      else inputRef.value?.clear()
      return
    }
    if (code !== first) {
      inputRef.value?.fail()
      error.value = t('appLock.mismatch')
      restart()
      return
    }
    first = null
    saving.value = true
    try {
      const ok = await appLock.enable(kind.value, code)
      if (!ok) {
        inputRef.value?.fail()
        error.value = t('appLock.saveFailed')
        restart()
        return
      }
      appToast.success({
        message: kind.value === 'pattern' ? t('appLock.patternSet') : t('appLock.pinSet'),
      })
      emit('done')
    } finally {
      saving.value = false
    }
  }

  function onPattern(dots: number[]): void {
    if (dots.length < PATTERN_MIN_DOTS) {
      inputRef.value?.fail()
      error.value = t('appLock.patternTooShort')
      return
    }
    void accept(patternToCode(dots))
  }
  return {
    t,
    kind,
    digits,
    step,
    error,
    saving,
    kindOptions,
    digitOptions,
    prompt,
    accept,
    onPattern,
  }
}

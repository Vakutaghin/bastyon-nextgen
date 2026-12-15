import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMicrophoneActivityStore } from '@/stores/microphone-activity-store'
import { useVoiceDictation } from '@/composables/use-voice-dictation'
type TextField = HTMLTextAreaElement | HTMLInputElement

export interface DictationProps {
  /** Поле, куда вставлять текст. */
  getElement: () => TextField | null
  /** Язык речи — коды интерфейса (ru, en, kr…). */
  language: string
  /** Поле заблокировано (пост публикуется): кнопка не нажимается, диктовка прерывается. */
  disabled?: boolean
}
export function useDictationButton(props: DictationProps) {
  const { t } = useI18n()
  const mic = useMicrophoneActivityStore()
  const micBusy = computed(() => (mic.call || mic.mesh || mic.message) && !active.value)

  const {
    usable,
    active,
    phase,
    installing,
    installPercent,
    level,
    speaking,
    loading,
    toggle,
    cancel,
  } = useVoiceDictation({
    getElement: () => props.getElement(),
    language: () => props.language,
  })

  // Без хвоста: дораспознанное пришло бы уже после публикации, в очищенную форму.
  watch(
    () => props.disabled,
    (disabled) => {
      if (disabled) cancel()
    }
  )

  // Дораспознавание хвоста после «стоп» — кнопка уже выключена: микрофон закрыт,
  // текст допишется сам. Раньше тут крутилось колесо, и казалось, что ввод не
  // остановился, пока не нажмёшь ещё раз.
  const busy = computed(() => installing.value || phase.value === 'starting')
  /** Запись идёт: полоски громкости; после «стоп» кнопка выглядит выключенной. */
  const recording = computed(() => active.value && phase.value !== 'finishing')

  const tooltip = computed<string>(() => {
    if (micBusy.value) return t('messenger.calls.micBusy')
    if (installing.value) return t('voiceInput.downloading', { percent: installPercent.value })
    switch (phase.value) {
      case 'starting':
        return t('voiceInput.starting')
      case 'listening':
        return loading.value ? t('voiceInput.preparing') : t('voiceInput.stop')
      case 'finishing':
        return t('voiceInput.finishing')
      default:
        return t('voiceInput.start')
    }
  })

  return {
    usable,
    active,
    level,
    speaking,
    loading,
    toggle,
    cancel,
    micBusy,
    busy,
    recording,
    tooltip,
  }
}

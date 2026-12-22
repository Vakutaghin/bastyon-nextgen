import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatFileSize } from '@/services/video-uploader/utils/video-formatter'
import { spokenCommandHints } from '@/helpers/voice-input/spoken-commands'
import type { VoicePunctuation } from '@/helpers/voice-input/model-punctuation'
import { useVoiceInputStore, voiceErrorText, type VoiceModelId } from '@/stores/voice-input-store'
import type { DialogOptions } from '@/services/dialog-types'
export function useVoiceInputSection(ask: (options: DialogOptions) => void) {
  const { t, locale } = useI18n()
  const store = useVoiceInputStore()

  /** Кто ставит знаки: человек голосом (по умолчанию) или модель. */
  const PUNCTUATION_MODES: VoicePunctuation[] = ['voice', 'model']

  onMounted(() => {
    void store.subscribe()
    void store.refresh()
  })

  const models = computed(() => store.status?.models ?? [])

  const statusLabel = computed<string>(() => {
    const active = store.activeModel
    return active
      ? t('voiceInput.settings.statusReady', { name: t(`voiceInput.models.${active}`) })
      : t('voiceInput.settings.statusNone')
  })

  const commands = computed(() => spokenCommandHints(String(locale.value)))

  function modelHint(id: VoiceModelId): string {
    if (id === 'turbo' && !store.status?.gpu) return t('voiceInput.models.turboHintCpu')
    return t(`voiceInput.models.${id}Hint`)
  }

  function onInstall(id: VoiceModelId): void {
    void store.installModel(id)
  }

  function onRemove(id: VoiceModelId): void {
    ask({
      title: t('voiceInput.settings.removeTitle', { name: t(`voiceInput.models.${id}`) }),
      content: t('voiceInput.settings.removeContent'),
      okText: t('voiceInput.settings.remove'),
      danger: true,
      cancelText: t('common.cancel'),
      onOk: () => store.removeModel(id),
    })
  }
  return {
    t,
    store,
    PUNCTUATION_MODES,
    models,
    statusLabel,
    commands,
    modelHint,
    onInstall,
    onRemove,
    formatFileSize,
    voiceErrorText,
  }
}

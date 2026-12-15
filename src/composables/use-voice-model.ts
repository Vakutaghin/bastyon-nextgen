import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { useTorStore } from '@/stores/tor-store'
import { useVoiceInputStore, type VoiceModelId } from '@/stores/voice-input-store'

export function useVoiceModel() {
  const { t } = useI18n()
  const store = useVoiceInputStore()
  const tor = useTorStore()

  const choice = ref<VoiceModelId>(store.model)
  watch(
    () => store.modalOpen,
    (open) => {
      if (open) choice.value = store.model
    }
  )

  const models = computed(() => store.status?.models ?? [])
  const choiceSize = computed(() => models.value.find((m) => m.id === choice.value)?.size ?? 0)
  const viaTor = computed(() => tor.wantsTor)

  function modelName(id: VoiceModelId | undefined): string {
    return id ? t(`voiceInput.models.${id}`) : ''
  }

  function modelHint(id: VoiceModelId): string {
    // Самой большой модели нужна видеокарта Apple: без неё она заметно медленнее.
    if (id === 'turbo' && !store.status?.gpu) return t('voiceInput.models.turboHintCpu')
    return t(`voiceInput.models.${id}Hint`)
  }

  function onDownload(): void {
    void store.installModel(choice.value)
  }

  function onRetry(): void {
    void store.installModel(store.model)
  }

  function onClose(): void {
    store.closeModal()
  }
  return {
    store,
    choice,
    models,
    choiceSize,
    viaTor,
    modelName,
    modelHint,
    onDownload,
    onRetry,
    onClose,
  }
}

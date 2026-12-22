<template>
  <!-- Голосовой ввод в поле: кнопка есть на компьютере и в Android, если
       процессор подходит. Модель и окно скачивания — общие (voice-model-modal). -->
  <Tooltip v-if="usable" :title="tooltip" placement="top" :mouse-enter-delay="0.3">
    <SC_DictationButton
      ref="buttonRef"
      type="button"
      :class="{ active: recording, speaking }"
      :aria-label="tooltip"
      :aria-pressed="recording"
      :disabled="disabled || micBusy"
      @mousedown.prevent
      @click="toggle"
    >
      <LoadingOutlined v-if="busy" spin />
      <SC_Bars v-else-if="recording" :class="{ loading }">
        <SC_Bar />
        <SC_Bar />
        <SC_Bar />
        <SC_Bar />
      </SC_Bars>
      <DictationIcon v-else />
    </SC_DictationButton>
  </Tooltip>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import Tooltip from '@/components/tooltip'
import { DictationIcon, LoadingOutlined } from '@/components/icons'
import { SC_Bar, SC_Bars, SC_DictationButton } from './styled'
import { useDictationButton, type DictationProps } from '@/composables/use-dictation-button'
const props = defineProps<DictationProps>()
const {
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
} = useDictationButton(props)
defineExpose({ cancel, active })
// Громкость — в CSS-переменную кнопки: полоски тянутся по ней (styled.ts).
const buttonRef = ref<HTMLElement | { $el?: HTMLElement } | null>(null)
watch(level, (value) => {
  const r = buttonRef.value
  const el = r instanceof HTMLElement ? r : (r?.$el ?? null)
  el?.style.setProperty('--level', value.toFixed(2))
})
</script>

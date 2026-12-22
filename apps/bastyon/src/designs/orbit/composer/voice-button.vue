<script setup lang="ts">
import { Mic, Square, AudioLines } from '@lucide/vue'
import { useDictationButton, type DictationProps } from '@/composables/use-dictation-button'
import OrbitButton from '../controls/orbit-button.vue'
import VoiceModel from './voice-model.vue'
const props = defineProps<DictationProps>()
const { usable, busy, tooltip, recording, speaking, toggle, micBusy } = useDictationButton(props)
</script>
<template>
  <OrbitButton
    v-if="usable"
    :variant="recording ? 'danger' : 'soft'"
    :icon-label="tooltip"
    :title="tooltip"
    :aria-pressed="recording"
    :busy="busy"
    :disabled="disabled || micBusy"
    @mousedown.prevent
    @click="toggle"
  >
    <AudioLines v-if="speaking" :size="20" /><Square v-else-if="recording" :size="18" /><Mic
      v-else
      :size="20"
    />
  </OrbitButton>
  <VoiceModel />
</template>

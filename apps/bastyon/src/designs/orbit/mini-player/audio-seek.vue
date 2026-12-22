<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { formatDuration } from '@/services/media/media-post'
import { SC_Seek } from './styled'
defineProps<{ duration: number; position: number }>()
const emit = defineEmits<{ seek: [event: Event] }>()
function step(event: KeyboardEvent, offset: number) {
  const range = event.target as HTMLInputElement
  range.value = String(range.valueAsNumber + offset)
  emit('seek', event)
}
const { t } = useI18n()
</script>
<template>
  <SC_Seek>
    <progress :max="duration || 1" :value="position" aria-hidden="true" />
    <input
      type="range"
      min="0"
      :max="duration"
      step="0.01"
      @keydown.left.prevent="step($event, -1)"
      @keydown.right.prevent="step($event, 1)"
      :value="position"
      :disabled="!duration"
      :aria-label="t('media.position')"
      :aria-valuetext="formatDuration(position) || '0:00'"
      @input="$emit('seek', $event)"
    />
  </SC_Seek>
</template>

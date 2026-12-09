<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAudioCallStore } from '../../store/audio-call-store'
import { formatDuration } from '../../helpers'
import { SC_CallActions } from './styled'
const props = defineProps<{ roomId: string }>()
const { t, locale } = useI18n()
const calls = useAudioCallStore()
const history = computed(() => calls.history(props.roomId))
function stamp(time: number) {
  return new Date(time).toLocaleString(locale.value === 'kr' ? 'ko' : locale.value, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
</script>
<template>
  <details v-if="history.length">
    <summary>
      {{ t('messenger.calls.history') }} ({{ history.length }}) -
      {{ t('messenger.calls.' + history[0]!.result) }}
    </summary>
    <ul>
      <li v-for="entry in history" :key="entry.id">
        {{ stamp(entry.time) }} - {{ t('messenger.calls.' + entry.result) }}
        <span v-if="entry.seconds !== undefined"> ({{ formatDuration(entry.seconds) }})</span>
      </li>
    </ul>
    <SC_CallActions v-if="calls.action(roomId) === 'dial'"
      ><button
        type="button"
        :disabled="!!calls.call || calls.recording"
        @click="calls.dial(roomId)"
      >
        {{ t('messenger.calls.dial') }}
      </button></SC_CallActions
    >
  </details>
</template>

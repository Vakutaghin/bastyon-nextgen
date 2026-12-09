<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAudioCallStore } from '../../store/audio-call-store'
import { SC_CallActions } from './styled'
const props = defineProps<{ roomId: string }>()
const calls = useAudioCallStore()
const { t } = useI18n()
const mode = computed(() => calls.action(props.roomId))
const busy = computed(() => !!calls.pendingRoom || !!calls.call || calls.recording)
function primary() {
  if (mode.value === 'dial') void calls.dial(props.roomId)
  else if (mode.value === 'allow' || mode.value === 'request')
    void calls.permission(props.roomId, mode.value)
}
</script>
<template>
  <SC_CallActions v-if="mode">
    <button
      type="button"
      :disabled="busy || mode === 'pending'"
      :title="t('messenger.calls.' + mode)"
      :aria-label="t('messenger.calls.' + mode)"
      @click="primary"
    >
      {{ t('messenger.calls.' + mode) }}
    </button>
    <button
      v-if="mode === 'allow'"
      type="button"
      :disabled="busy"
      @click="calls.permission(roomId, 'decline')"
    >
      {{ t('messenger.invite.decline') }}
    </button>
    <details v-if="calls.peer(roomId)?.mine">
      <summary :aria-label="t('messenger.calls.access')" :title="t('messenger.calls.access')">
        {{ t('messenger.calls.access') }}
      </summary>
      <button
        type="button"
        :disabled="!!calls.pendingRoom"
        @click="calls.permission(roomId, 'revoke')"
      >
        {{ t('messenger.calls.revoke') }}
      </button>
    </details>
  </SC_CallActions>
</template>

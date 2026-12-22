<script setup lang="ts">
import { useCallHistory } from '@/features/messenger/calls/use-call-history'
import { formatDuration } from '@/features/messenger/helpers'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { PhoneIcon, PhoneMissedIcon } from '@lucide/vue'
import { SC_CallLog } from './calls.styled'
const emit = defineEmits<{ close: [] }>()
const props = defineProps<{ roomId: string }>()
const { t, calls, history, stamp } = useCallHistory(props)
function callBack() {
  emit('close')
  void calls.dial(props.roomId)
}
</script>
<template>
  <OrbitDialog :open="true" :title="t('messenger.calls.history')" @update:open="emit('close')">
    <p>{{ t('messenger.calls.historyHint') }}</p>
    <SC_CallLog>
      <li v-for="entry in history" :key="entry.id" :class="{ missed: entry.result === 'missed' }">
        <PhoneMissedIcon :size="18" v-if="entry.result === 'missed'" />
        <PhoneIcon :size="18" v-else />
        <div>
          <strong
            ><template v-if="entry.direction"
              >{{ t('messenger.calls.' + entry.direction) }} - </template
            >{{ t('messenger.calls.' + entry.result) }}</strong
          >
          <time>{{ stamp(entry.time) }}</time>
        </div>
        <span v-if="entry.seconds !== undefined">{{ formatDuration(entry.seconds) }}</span>
      </li>
    </SC_CallLog>
    <template v-if="calls.action(roomId) === 'dial'" #actions>
      <OrbitButton
        :disabled="!!calls.call || calls.recording || !!calls.pendingRoom"
        @click="callBack"
      >
        <PhoneIcon :size="18" /> {{ t('messenger.calls.dial') }}
      </OrbitButton>
    </template>
  </OrbitDialog>
</template>

<script setup lang="ts">
import { useCallHistory } from '@/features/messenger/calls/use-call-history'
import { formatDuration } from '@/features/messenger/helpers'
import Modal from '@/components/modal'
import Button from '@/components/button'
import { PhoneIcon, PhoneMissedIcon } from '@/components/icons'
import { SC_CallLog } from './styled'
const emit = defineEmits<{ close: [] }>()
const props = defineProps<{ roomId: string }>()
const { t, calls, history, stamp } = useCallHistory(props)
function callBack() {
  emit('close')
  void calls.dial(props.roomId)
}
</script>
<template>
  <Modal open centered :width="440" :title="t('messenger.calls.history')" @cancel="emit('close')">
    <p>{{ t('messenger.calls.historyHint') }}</p>
    <SC_CallLog>
      <li v-for="entry in history" :key="entry.id" :class="{ missed: entry.result === 'missed' }">
        <PhoneMissedIcon v-if="entry.result === 'missed'" />
        <PhoneIcon v-else />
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
    <template v-if="calls.action(roomId) === 'dial'" #footer>
      <Button
        type="primary"
        :disabled="!!calls.call || calls.recording || !!calls.pendingRoom"
        @click="callBack"
      >
        <PhoneIcon /> {{ t('messenger.calls.dial') }}
      </Button>
    </template>
  </Modal>
</template>

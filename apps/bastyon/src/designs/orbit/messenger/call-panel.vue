<script setup lang="ts">
import { useCallMetrics } from './use-call-metrics'
import { useCallPanel } from '@/features/messenger/calls/use-call-panel'
import { formatDuration } from '@/features/messenger/helpers'
import { computed, ref, watch } from 'vue'
import { AudioLines, PhoneIncoming, Mic, MicOff, PhoneOff, Phone, X, Network } from '@lucide/vue'
import { layerRoot } from '@/services/layers/layer-root'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_CallPanel, SC_Paths } from './calls.styled'
const props = defineProps<{ dock: HTMLElement | null }>()
const portal = layerRoot()
const details = ref(false)

const {
  t,
  calls,
  native,
  blocked,
  play,
  output,
  outputError,
  outputs,
  selectOutput,
  dismiss,
  directions,
  routeLabel,
  path,
} = useCallPanel()
// Входящий вызов должен оставаться доступным поверх открытых окон.
const attached = computed(() => calls.phase !== 'incoming' && props.dock)
const routeText = computed(() => {
  const r = calls.routes
  return r && routeLabel.value === 'paths'
    ? t('messenger.calls.' + r.sending.kind) + ' / ' + t('messenger.calls.' + r.receiving.kind)
    : t('messenger.calls.' + routeLabel.value)
})
const diagnostics = useCallMetrics(calls)
const connected = computed(() => calls.phase === 'connected')
const muteLabel = computed(() => t(calls.muted ? 'messenger.calls.unmute' : 'messenger.calls.mute'))
const endLabel = computed(() =>
  t(calls.phase === 'incoming' ? 'messenger.invite.decline' : 'messenger.calls.hangup')
)
watch(
  () => calls.call,
  () => {
    details.value = false
  }
)
</script>
<template>
  <audio :key="calls.call?.callId" ref="callAudio" :muted="native.interrupted" />

  <Teleport :to="attached || portal">
    <SC_CallPanel
      v-if="calls.visible || calls.notice || calls.deliveryFailed"
      v-show="!details"
      :data-floating="!attached"
      data-testid="call-panel"
      :aria-label="t('messenger.calls.dial')"
    >
      <template v-if="calls.visible">
        <div class="strip">
          <div class="peer">
            <strong>{{ calls.peerName }}</strong>
            <small role="status">{{ t('messenger.calls.' + calls.phase) }}</small>
          </div>
          <time v-if="connected || calls.phase === 'recovering'">{{
            formatDuration(calls.elapsed)
          }}</time>
          <OrbitButton
            v-if="calls.phase === 'incoming'"
            :disabled="calls.recording"
            :icon-label="t('messenger.calls.answer')"
            :title="t('messenger.calls.answer')"
            @click="calls.answer()"
            ><PhoneIncoming :size="20"
          /></OrbitButton>
          <OrbitButton
            v-if="!calls.micLost && (connected || calls.phase === 'recovering')"
            :variant="calls.muted ? 'primary' : 'soft'"
            :icon-label="muteLabel"
            :title="muteLabel"
            :aria-pressed="calls.muted"
            :disabled="native.interrupted"
            @click="calls.toggleMute()"
          >
            <MicOff v-if="calls.muted" :size="19" /><Mic v-else :size="19" />
          </OrbitButton>
          <OrbitButton
            variant="danger"
            :icon-label="endLabel"
            :title="endLabel"
            @click="calls.end()"
            ><PhoneOff :size="19"
          /></OrbitButton>
        </div>
        <div v-if="connected" class="route">
          <button
            type="button"
            data-testid="call-route"
            aria-haspopup="dialog"
            @click="details = true"
          >
            <Network :size="16" />{{ routeText }}
          </button>
          <button v-if="outputs.length" type="button" @click="details = true">
            <AudioLines :size="17" />{{
              outputs.find((device) => device.id === output)?.label || t('messenger.calls.output')
            }}
          </button>
        </div>
        <p v-if="calls.phase === 'incoming' && calls.recording" role="status">
          {{ t(calls.dictating ? 'messenger.calls.dictating' : 'messenger.calls.recording') }}
        </p>
        <p v-if="calls.waitingName" role="status">
          {{ t('messenger.calls.waiting', { name: calls.waitingName }) }}
        </p>
        <p
          v-if="
            calls.phase === 'outgoing' && calls.remoteStatus && calls.remoteStatus !== 'ringing'
          "
          role="status"
        >
          {{ t('messenger.calls.' + calls.remoteStatus) }} {{ t('messenger.calls.otherDevices') }}
        </p>
        <p v-if="calls.deliveryFailed" role="alert">{{ t('messenger.calls.endFailed') }}</p>
        <p v-if="native.interrupted" role="status">{{ t('messenger.calls.phoneHold') }}</p>
        <p v-if="calls.backgroundUnavailable" role="status">{{ t('messenger.calls.keepOpen') }}</p>
        <p v-if="outputError" role="status">{{ t('messenger.calls.outputFailed') }}</p>
        <p v-if="calls.micLost" role="alert">{{ t('messenger.calls.micLost') }}</p>
        <p v-else-if="calls.muteSyncFailed" role="alert">
          {{ t('messenger.calls.muteSyncFailed') }}
        </p>

        <OrbitButton v-if="blocked" @click="play">{{ t('messenger.calls.play') }}</OrbitButton>
        <OrbitButton
          v-if="calls.micLost"
          :disabled="native.interrupted || calls.restoringMic"
          @click="calls.restoreMic()"
          >{{ t('messenger.calls.restoreMic') }}</OrbitButton
        >
      </template>
      <div v-else class="strip">
        <Phone :size="18" />
        <div class="peer">
          <p v-if="calls.notice" role="status">{{ t('messenger.calls.' + calls.notice) }}</p>
          <p v-if="calls.deliveryFailed" role="alert">{{ t('messenger.calls.endFailed') }}</p>
          <OrbitButton
            v-if="calls.canRetryAnswer"
            :disabled="calls.recording"
            @click="calls.retryAnswer()"
            >{{ t('messenger.history.retry') }}</OrbitButton
          >
        </div>
        <OrbitButton variant="ghost" :icon-label="t('messenger.close')" @click="dismiss"
          ><X :size="18"
        /></OrbitButton>
      </div>
    </SC_CallPanel>
  </Teleport>
  <OrbitDialog
    v-if="details && calls.visible"
    v-model:open="details"
    :title="t('messenger.calls.paths')"
  >
    <SC_Paths data-testid="call-paths">
      <p v-if="!connected" role="status">{{ t('messenger.calls.' + calls.phase) }}</p>
      <template v-else>
        <label v-if="outputs.length">
          {{ t('messenger.calls.output') }}
          <select
            :value="output"
            :disabled="native.pending || native.interrupted"
            @change="selectOutput"
          >
            <option v-if="!native.enabled" value="">{{ t('messenger.calls.systemOutput') }}</option>
            <option v-else-if="!output" disabled value="">
              {{ t('messenger.calls.unknown') }}
            </option>
            <option v-for="device in outputs" :key="device.id" :value="device.id">
              {{ device.label }}
            </option>
          </select>
        </label>

        <p v-if="outputError" role="alert">{{ t('messenger.calls.outputFailed') }}</p>
        <div v-for="dir in directions" :key="dir">
          <p>
            <strong
              >{{ t('messenger.calls.' + dir) }} -
              {{ t('messenger.calls.' + (calls.routes?.[dir].kind ?? 'measuring')) }}<br
            /></strong>
            {{ path(calls.routes?.[dir], dir === 'receiving') }}
          </p>
          <small v-for="line in diagnostics[dir]" :key="line">{{ line }}</small>
        </div>
        <ol v-if="calls.transitions.length > 1" :aria-label="t('messenger.calls.paths')">
          <li v-for="(change, index) in calls.transitions" :key="index">
            {{ formatDuration(change.time) }} - {{ t('messenger.calls.' + change.sending) }} /
            {{ t('messenger.calls.' + change.receiving) }}
          </li>
        </ol>
        <p>{{ t('messenger.calls.signalling') }} - Matrix</p>
      </template>
    </SC_Paths>
    <template #actions>
      <OrbitButton variant="soft" @click="details = false">{{ t('common.close') }}</OrbitButton>
      <OrbitButton variant="danger" @click="calls.end()">{{ endLabel }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>

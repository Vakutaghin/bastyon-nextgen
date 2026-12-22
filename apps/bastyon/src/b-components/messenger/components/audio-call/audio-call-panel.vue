<script setup lang="ts">
import { formatDuration } from '@/features/messenger/helpers'
import { SC_CallActions, SC_CallPanel } from './styled'
import { useCallPanel } from '@/features/messenger/calls/use-call-panel'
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
  compact,
  directions,
  routeLabel,
  path,
} = useCallPanel()
</script>
<template>
  <audio :key="calls.call?.callId" ref="callAudio" :muted="native.interrupted" />
  <SC_CallPanel v-if="calls.visible" :aria-label="t('messenger.calls.dial')">
    <strong>{{ calls.peerName }}</strong>
    <p role="status">
      {{ t('messenger.calls.' + calls.phase) }}
      <span v-if="calls.phase === 'connected' || calls.phase === 'recovering'">{{
        formatDuration(calls.elapsed)
      }}</span>
    </p>
    <p v-if="calls.phase === 'incoming' && calls.recording" role="status">
      {{ t(calls.dictating ? 'messenger.calls.dictating' : 'messenger.calls.recording') }}
    </p>
    <p v-if="calls.waitingName" role="status">
      {{ t('messenger.calls.waiting', { name: calls.waitingName }) }}
    </p>
    <p
      v-if="calls.phase === 'outgoing' && calls.remoteStatus && calls.remoteStatus !== 'ringing'"
      role="status"
    >
      {{ t('messenger.calls.' + calls.remoteStatus) }} {{ t('messenger.calls.otherDevices') }}
    </p>
    <p v-if="calls.deliveryFailed" role="alert">{{ t('messenger.calls.endFailed') }}</p>
    <p v-if="native.interrupted" role="status">{{ t('messenger.calls.phoneHold') }}</p>
    <details v-if="!compact && calls.phase === 'connected'">
      <summary>{{ t('messenger.calls.' + routeLabel) }}</summary>
      <div v-for="dir in directions" :key="dir">
        <p>
          <strong>{{ t('messenger.calls.' + dir) }}</strong>
          {{ path(calls.routes?.[dir], dir === 'receiving') }}
        </p>
        <small>
          ICE {{ calls.routes?.[dir].local ?? '?' }}/{{ calls.routes?.[dir].remote ?? '?' }} ({{
            calls.metrics?.[dir].localProtocol ?? '?'
          }}/{{ calls.metrics?.[dir].remoteProtocol ?? '?' }})
          <template v-if="calls.metrics?.[dir].relayProtocol">
            TURN {{ calls.metrics[dir].relayProtocol }}</template
          >
          <br />RTT {{ calls.metrics?.[dir].rttMs ?? '?' }} ms, jitter
          {{ calls.metrics?.[dir].jitterMs ?? '?' }} ms <br />RTP +{{
            calls.metrics?.[dir].packets ?? '?'
          }}, {{ t('messenger.calls.lost') }} {{ calls.metrics?.[dir].lost ?? '?' }}
        </small>
      </div>
      <ol v-if="calls.transitions.length > 1" :aria-label="t('messenger.calls.paths')">
        <li v-for="(change, index) in calls.transitions" :key="index">
          {{ formatDuration(change.time) }} - {{ t('messenger.calls.' + change.sending) }} /
          {{ t('messenger.calls.' + change.receiving) }}
        </li>
      </ol>
      <p>{{ t('messenger.calls.signalling') }} - Matrix</p>
    </details>
    <label v-if="!compact && outputs.length && calls.phase === 'connected'">
      {{ t('messenger.calls.output') }}
      <select
        :value="output"
        :disabled="native.pending || native.interrupted"
        @change="selectOutput"
      >
        <option v-if="!native.enabled" value="">{{ t('messenger.calls.systemOutput') }}</option>
        <option v-else-if="!output" disabled value="">{{ t('messenger.calls.unknown') }}</option>
        <option v-for="device in outputs" :key="device.id" :value="device.id">
          {{ device.label }}
        </option>
      </select>
    </label>
    <p v-if="calls.backgroundUnavailable" role="status">{{ t('messenger.calls.keepOpen') }}</p>
    <p v-if="outputError" role="status">{{ t('messenger.calls.outputFailed') }}</p>
    <p v-if="calls.micLost" role="alert">{{ t('messenger.calls.micLost') }}</p>
    <p v-else-if="calls.muteSyncFailed" role="alert">
      {{ t('messenger.calls.muteSyncFailed') }}
    </p>
    <SC_CallActions>
      <button
        v-if="calls.phase === 'incoming'"
        type="button"
        :disabled="calls.recording"
        @click="calls.answer()"
      >
        {{ t('messenger.calls.answer') }}
      </button>
      <button v-if="blocked" type="button" @click="play">{{ t('messenger.calls.play') }}</button>
      <button
        v-if="calls.micLost"
        type="button"
        :disabled="native.interrupted || calls.restoringMic"
        @click="calls.restoreMic()"
      >
        {{ t('messenger.calls.restoreMic') }}
      </button>
      <button
        v-else-if="calls.phase === 'connected' || calls.phase === 'recovering'"
        type="button"
        :aria-pressed="calls.muted"
        :disabled="native.interrupted"
        @click="calls.toggleMute()"
      >
        {{ t(calls.muted ? 'messenger.calls.unmute' : 'messenger.calls.mute') }}
      </button>
      <button type="button" @click="calls.end()">
        {{ t(calls.phase === 'incoming' ? 'messenger.invite.decline' : 'messenger.calls.hangup') }}
      </button>
      <button
        v-if="calls.phase === 'connected' || calls.phase === 'recovering'"
        type="button"
        :aria-expanded="!compact"
        @click="compact = !compact"
      >
        {{ t(compact ? 'messenger.calls.paths' : 'header.collapse') }}
      </button>
    </SC_CallActions>
  </SC_CallPanel>
  <SC_CallPanel v-else-if="calls.notice || calls.deliveryFailed">
    <p v-if="calls.notice" role="status">{{ t('messenger.calls.' + calls.notice) }}</p>
    <p v-if="calls.deliveryFailed" role="alert">{{ t('messenger.calls.endFailed') }}</p>
    <SC_CallActions>
      <button
        v-if="calls.canRetryAnswer"
        type="button"
        :disabled="calls.recording"
        @click="calls.retryAnswer()"
      >
        {{ t('messenger.history.retry') }}
      </button>
      <button type="button" @click="dismiss">
        {{ t('messenger.close') }}
      </button></SC_CallActions
    >
  </SC_CallPanel>
</template>

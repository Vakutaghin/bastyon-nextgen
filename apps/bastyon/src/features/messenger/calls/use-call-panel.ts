import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useAudioCallStore } from '@/features/messenger/store/audio-call-store'
import { playSound } from '@/services/app-sounds'
import { matrixService } from '@/features/messenger/services/matrix-service'
import { useIncomingCallAlert } from './use-incoming-call-alert'
import { useCallPlayer } from './use-call-player'
import type { AudioRoute } from '@/features/messenger/services/audio-call/route'

export function useCallPanel() {
  const { t } = useI18n()
  const calls = useAudioCallStore()
  const { stream } = storeToRefs(calls)
  const native = calls.androidOutputs
  const player = useCallPlayer(stream, !native.enabled)
  const { blocked, play } = player
  const output = computed(() => (native.enabled ? native.selected : player.output.value))
  const outputError = computed(() => (native.enabled ? native.failed : player.outputError.value))
  const outputs = computed(() => {
    if (native.enabled) {
      const devices = native.outputs
      return devices.map((device) => {
        const { id, kind } = device
        const label = t('messenger.calls.' + kind)
        const sameKind = devices.filter((device) => device.kind === kind)
        return {
          id,
          label: sameKind.length > 1 ? label + ' ' + (sameKind.indexOf(device) + 1) : label,
        }
      })
    }
    return player.outputs.value.map((device, index) => ({
      id: device.deviceId,
      label: device.label || t('messenger.calls.output') + ' ' + (index + 1),
    }))
  })
  const outputOptions = computed(() => {
    const devices = outputs.value.map(({ id, label }) => ({ value: id, label }))
    if (!native.enabled)
      return [{ value: '', label: t('messenger.calls.systemOutput') }, ...devices]
    if (output.value) return devices
    return [{ value: '', label: t('messenger.calls.unknown'), disabled: true }, ...devices]
  })
  function selectOutput(id: string) {
    if (native.enabled) void native.select(id)
    else void player.selectOutput(id)
  }
  watch(
    () => native.interrupted,
    (held, wasHeld) => {
      if (wasHeld && !held && calls.call && stream.value) void play()
    }
  )
  function dismiss() {
    calls.notice = null
    calls.deliveryFailed = false
  }
  const compact = ref(false)
  useIncomingCallAlert(
    computed(() => {
      void calls.revision
      const call = calls.call
      return call &&
        calls.phase === 'incoming' &&
        calls.inviteExpiresAt &&
        !matrixService.isRoomMuted(call.roomId)
        ? call.callId
        : null
    }),
    () => calls.inviteExpiresAt
  )
  watch(
    () => (calls.phase === 'incoming' ? calls.call : null),
    (call, _, cleanup) => {
      if (!call) return
      const ring = () => {
        if (!matrixService.isRoomMuted(call.roomId)) playSound('message')
      }
      ring()
      const timer = setInterval(ring, 4000)
      cleanup(() => clearInterval(timer))
    },
    { immediate: true }
  )
  watch(
    () => calls.call,
    () => {
      compact.value = false
    }
  )
  const directions = ['sending', 'receiving'] as const
  const routeLabel = computed(() => {
    const r = calls.routes
    if (!r) return 'measuring'
    if (r.sending.kind === r.receiving.kind) return r.sending.kind
    return 'paths'
  })
  function path(route: AudioRoute | undefined, receiving = false) {
    if (!route || route.kind === 'unknown') return t('messenger.calls.unknown')
    const side = (v: AudioRoute['local'], owner: string) => {
      if (v === 'relay') return 'TURN (' + owner + ')'
      return !v || v === 'prflx' ? t('messenger.calls.unknown') : ''
    }
    const me = t('messenger.you')
    const nodes = [
      me,
      side(route.localRelay ? 'relay' : route.local, me),
      side(route.remote, calls.peerName),
      calls.peerName,
    ].filter(Boolean)
    return (receiving ? nodes.reverse() : nodes).join(' -> ')
  }
  return {
    t,
    calls,
    native,
    blocked,
    play,
    output,
    outputError,
    outputs,
    outputOptions,
    selectOutput,
    dismiss,
    compact,
    directions,
    routeLabel,
    path,
  }
}

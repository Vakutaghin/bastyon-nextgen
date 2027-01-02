import { computed, ref, shallowRef, watch, watchEffect } from 'vue'
import { defineStore } from 'pinia'
import {
  CallEvent,
  ClientEvent,
  RoomStateEvent,
  RoomEvent,
  type MatrixCall,
  type MatrixClient,
  type MatrixEvent,
} from 'matrix-js-sdk'
import { CallErrorCode, CallState, type CallError } from 'matrix-js-sdk/lib/webrtc/call'
import { useMicrophoneActivityStore } from '@/stores/microphone-activity-store'
import { TOR_ENABLED_KEY } from '@/helpers/tor/tor-gate'
import { useCallAccess } from '../services/audio-call/use-call-access'
import { useCallLog, outcome } from '../services/audio-call/use-call-log'
import { useCallDiagnostics, type CallDiagnostics } from '../services/audio-call/diagnostics'
import { createTurnPool, watchNetworkChange } from '../services/audio-call/turn-pool'
import { watchMediaFlow, watchRecovery } from '../services/audio-call/recovery'
import { useCallMonitor } from '../services/audio-call/use-call-monitor'
import { chatUserName } from '../helpers'
import { useAndroidCallOutputs, useAndroidCallService } from '../services/audio-call/android'
import { useCallMicrophone } from '../services/audio-call/microphone'
import { validAudioInvite } from '../services/audio-call/policy'
import {
  deviceStatus,
  pendingInvites,
  reportDevice,
  resolved,
  useEndDelivery,
  type DeviceStatus,
} from '../services/audio-call/signalling'
import type { CallResult } from '../services/audio-call/history'
type CallPhase = 'incoming' | 'outgoing' | 'connecting' | 'connected' | 'recovering'

export const useAudioCallStore = defineStore('audioCall', () => {
  const client = shallowRef<MatrixClient | null>(null)
  const call = shallowRef<MatrixCall | null>(null)
  const peerId = ref('')
  const peerName = ref('')
  const phase = ref<CallPhase>('connecting')
  const elapsed = ref(0)
  const stats = useCallMonitor(elapsed)
  const { routes, metrics, transitions } = stats
  const stream = shallowRef<MediaStream | null>(null)
  const capturing = ref<string | null>(null)
  const androidOutputs = useAndroidCallOutputs(capturing)
  const mic = useCallMicrophone(call, capturing, androidOutputs.interrupted)
  const backgroundUnavailable = useAndroidCallService(capturing)
  const inviteExpiresAt = ref(0)
  const activity = useMicrophoneActivityStore()
  const recording = computed(() => activity.recording)
  const incoming = ref(false)
  const diagnostics = useCallDiagnostics()
  const pool = createTurnPool()
  let recovery: ReturnType<typeof watchRecovery> | undefined
  const summaries = new WeakMap<MatrixCall, CallDiagnostics>()
  const delivery = useEndDelivery((failedCall) => {
    const data = summaries.get(failedCall)
    if (data) data.endUndelivered = true
  })
  const remoteStatus = ref<DeviceStatus>()
  const waitingName = ref('')
  const retryInvite = shallowRef<MatrixEvent>()
  let queue: ReturnType<typeof pendingInvites> | undefined
  const revision = ref(0)
  const notice = ref<CallResult | null>(null)
  const { relations, pendingRoom, inspect, peer, eligible, action, permission } = useCallAccess(
    client,
    revision
  )
  const log = useCallLog(client, call, revision, action)
  const { history, shortcut, rowAction, markViewed, onTimeline } = log
  const answering = ref(false)
  const visible = computed(
    () => !!call.value && (!incoming.value || phase.value !== 'connecting' || answering.value)
  )
  let release = () => {}
  let unbind = () => {}
  let result: CallResult | null = null
  let started = 0

  function end(immediate = false) {
    const current = call.value
    if (!current) return
    if (immediate) {
      const data = summaries.get(current)
      if (data && data.result === 'active') data.result = 'policy'
      // A policy change also invalidates any streams cached by this client.
      current.peerConn?.close()
      client.value?.getMediaHandler().stopAllStreams()
    }
    if (current.state === CallState.Ringing) {
      result = 'declined'
      current.reject()
    } else {
      if (!result && !started && !incoming.value) result = 'cancelled'
      current.hangup(CallErrorCode.UserHangup, false)
    }
  }

  function track(
    next: MatrixCall,
    id: string,
    name: string,
    inbound: boolean,
    invite?: MatrixEvent,
    autoAnswer = false
  ) {
    const remaining = invite
      ? Math.min(120000, invite.getContent().lifetime) - Math.max(0, invite.getLocalAge())
      : undefined
    remoteStatus.value = undefined
    if (
      retryInvite.value &&
      queue?.pending.get(retryInvite.value.getRoomId()!) === retryInvite.value
    )
      queue.drop(retryInvite.value.getRoomId()!)
    retryInvite.value = undefined
    capturing.value = null
    inviteExpiresAt.value = remaining === undefined ? 0 : Date.now() + remaining
    incoming.value = inbound
    peerId.value = id
    peerName.value = chatUserName(id, {}, name)
    phase.value = inbound ? 'connecting' : 'outgoing'
    activity.call = true
    call.value = next
    elapsed.value = 0
    started = 0
    result = null
    answering.value = false
    notice.value = null
    const time = Date.now()
    // Also covers TURN lookup before the SDK installs its own ringing timer.
    const expires =
      remaining === undefined
        ? undefined
        : setTimeout(() => {
            if (call.value === next && !started && !answering.value)
              next.hangup(CallErrorCode.InviteTimeout, false)
          }, remaining)
    const data = diagnostics.begin()
    summaries.set(next, data)
    const flow = watchMediaFlow(() => {
      if (call.value === next) recovery?.stalled()
    })
    const monitor = stats.watchConnection(
      update,
      () => {
        mic.sync()
        if (mic.micLost.value) data.microphoneLost = true
        if (started) elapsed.value = Math.floor((Date.now() - started) / 1000)
      },
      () => phase.value === 'connected',
      (paths, sample) => {
        data.metrics.sample(paths, sample)
        flow(sample)
      },
      (url) => recovery?.selectedRelay(url)
    )
    const attach = (pc: RTCPeerConnection) => {
      if (call.value !== next || !client.value) return
      monitor.attach(pc)
      recovery?.stop()
      recovery = watchRecovery(
        pc,
        client.value,
        !inbound,
        data,
        (cause) => {
          if (call.value !== next || next.callHasEnded()) return
          data.result = cause
          if (cause === 'iceTimeout') result = 'failed'
          next.hangup(
            cause === 'iceTimeout' ? CallErrorCode.IceFailed : CallErrorCode.UserHangup,
            false
          )
        },
        pool
      )
    }
    // Matrix hold disables the sender track independently of the user's microphone mute.
    let heldForPhone = false
    const syncPhoneHold = () => {
      if (call.value !== next || !next.peerConn || !next.localUsermediaFeed || next.callHasEnded())
        return
      const hold = androidOutputs.interrupted.value
      if (heldForPhone === hold) return
      heldForPhone = hold
      next.setRemoteOnHold(hold)
    }
    const stopPhoneHold = watch(androidOutputs.interrupted, syncPhoneHold, { flush: 'sync' })
    const feeds = () => {
      if (call.value !== next || (inbound && !answering.value && !started)) return
      syncPhoneHold()
      mic.sync()
      stream.value = next.remoteUsermediaStream ?? null
    }
    function update() {
      if (call.value !== next) return
      if (next.state === CallState.Ended) {
        if (next.hangupReason === CallErrorCode.Replaced) {
          release()
          return
        }
        // ICE may connect before the SDK finishes sending the answer.
        // A local answer failure is never a completed conversation.
        const answerFailed =
          next.hangupParty === 'local' &&
          (next.hangupReason === CallErrorCode.NoUserMedia ||
            next.hangupReason === CallErrorCode.SendAnswer ||
            next.hangupReason === CallErrorCode.CreateAnswer ||
            next.hangupReason === CallErrorCode.SetLocalDescription)
        if (answerFailed) started = 0
        if (!started)
          delivery.setDeadline(next, remaining === undefined ? time + 60000 : time + remaining)
        if (
          invite &&
          answering.value &&
          !started &&
          client.value &&
          answerFailed &&
          eligible(next.roomId)?.id === id
        ) {
          reportDevice(client.value, invite, 'unavailable')
          queue?.keep(invite)
          if (queue?.pending.get(next.roomId) === invite) retryInvite.value = invite
        }
        let final = result ?? outcome(next, !!started, inbound)
        if (!inbound && final === 'missed')
          final =
            remoteStatus.value === 'busy' || remoteStatus.value === 'unavailable'
              ? remoteStatus.value
              : 'noAnswer'
        if (data.result === 'active') {
          data.result =
            final === 'failed' || final === 'micError' ? final : started ? 'ended' : 'unanswered'
        }
        notice.value = final
        log.add({
          room: next.roomId,
          id: next.callId,
          direction: inbound ? 'inbound' : 'outbound',
          result: final,
          time,
          seconds: started ? Math.floor((Date.now() - started) / 1000) : undefined,
        })
        release()
        return
      }
      if (next.state === CallState.Ringing) {
        phase.value = 'incoming'
        if (autoAnswer) {
          autoAnswer = false
          // Let the SDK register the call and replay buffered ICE first.
          setTimeout(() => {
            if (
              call.value === next &&
              client.value &&
              !resolved(client.value, next.roomId, next.callId, true) &&
              eligible(next.roomId)?.id === id
            )
              void answer()
          }, 0)
        }
      } else if (next.state === CallState.Connected) {
        if (!started) started = Date.now()
        phase.value = 'connected'
        feeds()
      } else if (started) phase.value = 'recovering'
      else if (next.state === CallState.Connecting || inbound) phase.value = 'connecting'
      if (started && monitor.disconnected()) phase.value = 'recovering'
      if (phase.value !== 'connected') monitor.reset()
    }
    const failure = (err: CallError) => {
      result = err.code === CallErrorCode.NoUserMedia ? 'micError' : 'failed'
    }
    next.on(CallEvent.Error, failure)
    next.on(CallEvent.State, update)
    next.on(CallEvent.FeedsChanged, feeds)
    next.on(CallEvent.PeerConnectionCreated, attach)

    release = () => {
      stopPhoneHold()
      recovery?.stop()
      recovery = undefined
      monitor.stop()
      clearTimeout(expires)
      next.off(CallEvent.State, update)
      next.off(CallEvent.FeedsChanged, feeds)
      next.off(CallEvent.PeerConnectionCreated, attach)
      // An outstanding getUserMedia promise may still reject and emit 'error'.
      // Its listener must no longer touch the following call.
      next.off(CallEvent.Error, failure)
      next.on(CallEvent.Error, () => {})
      mic.reset()
      inviteExpiresAt.value = 0
      activity.call = false
      call.value = null
      stream.value = null

      release = () => {}
    }
  }

  function refresh() {
    revision.value++
    const active = call.value
    if (active && eligible(active.roomId)?.id !== peerId.value) end(true)
  }
  function bind(c: MatrixClient) {
    unbind()
    client.value = c
    const invites = pendingInvites(c)
    queue = invites
    const detachDelivery = delivery.bind(c)
    const detachDiagnostics = diagnostics.bind(c)
    const offNetwork = watchNetworkChange(() => {
      pool.clear()
      recovery?.networkChanged()
    })
    const onDevice = (event: MatrixEvent) => {
      const active = call.value
      if (!active || incoming.value || phase.value !== 'outgoing') return
      const status = deviceStatus(event, active, peerId.value)
      if (status) remoteStatus.value = status
    }
    c.on(ClientEvent.ToDeviceEvent, onDevice)
    const admit = (next: MatrixCall, ev: MatrixEvent) => {
      const p = inspect(next.roomId)
      if (!p?.mine || !p.theirs || !validAudioInvite(ev, p.id, next.roomId)) return false
      if (p.unchecked || !c.isInitialSyncComplete()) {
        invites.keep(ev)
        return false
      }
      let crossing = false
      if (call.value) {
        if (!incoming.value && call.value.roomId === next.roomId && phase.value === 'outgoing') {
          // Both peers dialled. The smaller ID wins, and only a local dial
          // authorizes answering the winning offer without a second tap.
          if (call.value.callId <= next.callId) return false
          crossing = true
          call.value.hangup(CallErrorCode.Replaced, true)
        } else {
          if (
            call.value.callId !== next.callId &&
            invites.pending.get(next.roomId)?.getId() !== ev.getId()
          ) {
            invites.keep(ev)
            reportDevice(c, ev, 'busy')
          }
          return false
        }
      }
      invites.drop(next.roomId)
      track(next, p.id, p.name, true, ev, crossing)
      return true
    }
    c.acceptCallInvite = admit
    const stopQueue = watchEffect(() => {
      void revision.value
      const retry = retryInvite.value
      if (retry && invites.pending.get(retry.getRoomId()!) !== retry) retryInvite.value = undefined
      let first: { event: MatrixEvent; name: string } | undefined
      for (const [room, event] of invites.pending) {
        const p = inspect(room)
        if (!p?.mine || !p.theirs || p.id !== event.getSender()) {
          invites.drop(room)
          if (retry === event) retryInvite.value = undefined
          continue
        }
        if (!first && !p.unchecked && c.isInitialSyncComplete() && retry !== event)
          first = { event, name: chatUserName(p.id, {}, p.name) }
      }
      waitingName.value = call.value && first ? first.name : ''
      if (!first || call.value) return
      const { event } = first
      invites.resume(event, () => {
        if (client.value !== c || call.value) return false
        if (eligible(event.getRoomId()!)?.id === event.getSender())
          reportDevice(c, event, 'ringing')
        return true
      })
    })
    c.on(RoomEvent.Timeline, onTimeline)
    const stateChanged = (e: MatrixEvent) => {
      if (
        [
          'm.room.member',
          'm.room.join_rules',
          'm.room.callsEnabled',
          'm.room.request_calls_access',
          'm.room.canonical_alias',
          'm.room.name',
        ].includes(e.getType())
      )
        refresh()
    }
    const storage = (e: StorageEvent) => {
      if (!e.key || e.key === TOR_ENABLED_KEY) refresh()
    }
    c.on(RoomStateEvent.Events, stateChanged)
    c.on(ClientEvent.AccountData, refresh)
    c.on(ClientEvent.Sync, refresh)
    window.addEventListener('storage', storage)
    const stop = watch(
      () => {
        const active = call.value
        return active ? eligible(active.roomId)?.id : null
      },
      (id) => {
        if (call.value && id !== peerId.value) end(true)
      },
      { flush: 'sync' }
    )
    unbind = () => {
      c.acceptCallInvite = () => false
      c.off(RoomEvent.Timeline, onTimeline)
      c.off(ClientEvent.ToDeviceEvent, onDevice)
      stopQueue()
      invites.dispose()
      queue = undefined
      retryInvite.value = undefined
      waitingName.value = ''
      detachDelivery()
      stop()
      c.off(RoomStateEvent.Events, stateChanged)
      c.off(ClientEvent.AccountData, refresh)
      c.off(ClientEvent.Sync, refresh)
      window.removeEventListener('storage', storage)
      end(true)
      release()
      notice.value = null
      pendingRoom.value = ''
      offNetwork()
      pool.clear()
      detachDiagnostics()
      log.clear()
      client.value = null
      unbind = () => {}
    }
    return () => {
      if (client.value === c) unbind()
    }
  }

  async function dial(room: string) {
    const p = eligible(room)
    if (!p || action(room) !== 'dial' || recording.value || call.value) return
    const next = client.value?.createCall(room)
    if (!next) return
    next.invitee = p.id
    track(next, p.id, p.name, false)
    try {
      await next.placeVoiceCall()
    } catch {
      if (call.value === next) {
        result = 'failed'
        end(true)
      }
    }
  }
  async function answer() {
    const next = call.value
    if (
      !next ||
      next.state !== CallState.Ringing ||
      answering.value ||
      recording.value ||
      !eligible(next.roomId)
    )
      return
    answering.value = true
    inviteExpiresAt.value = 0
    try {
      await next.answer(true, false)
    } catch {
      if (call.value === next) {
        result = 'failed'
        end(true)
      }
    }
  }
  function toggleMute() {
    if (phase.value === 'connected' || phase.value === 'recovering') return mic.toggleMute()
  }
  function restoreMic() {
    if (client.value && (phase.value === 'connected' || phase.value === 'recovering'))
      return mic.restore(client.value)
  }
  return {
    bind,
    history,
    shortcut,
    rowAction,
    markViewed,
    waitingName,
    remoteStatus,
    deliveryFailed: delivery.failed,
    checkingBlocks: computed(() => relations.isLoading),
    retryBlocks: () => {
      if (!relations.isLoading) void relations.refresh()
    },
    canRetryAnswer: computed(() => !!retryInvite.value),
    retryAnswer: () => {
      const event = retryInvite.value
      if (!event || call.value || recording.value) return
      queue?.resume(event, () => {
        const room = event.getRoomId()!
        if (
          call.value ||
          event !== retryInvite.value ||
          !client.value ||
          eligible(room)?.id !== event.getSender()
        )
          return false
        reportDevice(client.value, event, 'ringing')
        return true
      })
    },
    action,
    permission,
    peer,
    dial,
    answer,
    end,
    toggleMute,
    call,
    visible,
    phase,
    peerName,
    restoreMic,
    muted: mic.muted,
    micLost: mic.micLost,
    restoringMic: mic.restoringMic,
    muteSyncFailed: mic.muteSyncFailed,
    recording,
    dictating: computed(() => activity.dictation),
    inviteExpiresAt,
    androidOutputs,
    backgroundUnavailable,
    capturing,
    incoming,
    elapsed,
    routes,
    metrics,
    transitions,
    stream,
    pendingRoom,
    notice,
    revision,
  }
})

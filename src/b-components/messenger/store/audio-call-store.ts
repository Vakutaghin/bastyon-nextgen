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
import { useTorStore } from '@/stores/tor-store'
import { torEnabledInStorage, TOR_ENABLED_KEY } from '@/helpers/tor/tor-gate'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { chatUserName, getAddressFromMatrixId } from '../helpers'
import { saveCallAccess, type AccessChoice, type AccessIssue } from '../services/audio-call/access'
import { useAndroidCallOutputs, useAndroidCallService } from '../services/audio-call/android'
import { useCallMicrophone } from '../services/audio-call/microphone'
import { audioCallPeer, validAudioInvite } from '../services/audio-call/policy'
import {
  counterDelta,
  readAudioCallRoutes,
  type AudioCallRoutes,
  type AudioMetrics,
} from '../services/audio-call/route'

import {
  deviceStatus,
  pendingInvites,
  reportDevice,
  resolved,
  useEndDelivery,
  type DeviceStatus,
} from '../services/audio-call/signalling'
import {
  callHistory,
  isHistoryEvent,
  type CallResult,
  type CallRecord,
} from '../services/audio-call/history'
type CallPhase = 'incoming' | 'outgoing' | 'connecting' | 'connected' | 'recovering'

function outcome(call: MatrixCall, connected: boolean, inbound: boolean): CallResult {
  if (call.hangupReason === CallErrorCode.AnsweredElsewhere) return 'elsewhere'
  if (call.hangupReason === CallErrorCode.InviteTimeout || !call.hangupReason) return 'missed'
  if (call.hangupReason !== CallErrorCode.UserHangup) return 'failed'
  if (connected) return 'ended'
  return inbound || call.hangupParty === 'local' ? 'cancelled' : 'declined'
}

export const useAudioCallStore = defineStore('audioCall', () => {
  const client = shallowRef<MatrixClient | null>(null)
  const call = shallowRef<MatrixCall | null>(null)
  const peerId = ref('')
  const peerName = ref('')
  const phase = ref<CallPhase>('connecting')
  const elapsed = ref(0)
  const routes = shallowRef<AudioCallRoutes | null>(null)
  const metrics = shallowRef<AudioMetrics | null>(null)
  const transitions = shallowRef<{ time: number; sending: string; receiving: string }[]>([])
  const stream = shallowRef<MediaStream | null>(null)
  const capturing = ref<string | null>(null)
  const androidOutputs = useAndroidCallOutputs(capturing)
  const mic = useCallMicrophone(call, capturing, androidOutputs.interrupted)
  const backgroundUnavailable = useAndroidCallService(capturing)
  const inviteExpiresAt = ref(0)
  const activity = useMicrophoneActivityStore()
  const recording = computed(() => activity.recording)
  const incoming = ref(false)
  const delivery = useEndDelivery()
  const remoteStatus = ref<DeviceStatus>()
  const waitingName = ref('')
  const retryInvite = shallowRef<MatrixEvent>()
  let queue: ReturnType<typeof pendingInvites> | undefined
  const pendingRoom = ref('')
  const revision = ref(0)
  const notice = ref<CallResult | null>(null)
  const recent = shallowRef(new Map<string, CallRecord & { room: string }>())
  const shortcut = shallowRef<{ room: string; target: 'access' | 'history' }>()
  const viewed = ref(new Map<string, string>())
  const cache = new WeakMap<MatrixEvent[], MatrixEvent[]>()
  function history(room: string) {
    void revision.value
    const timeline = client.value?.getRoom(room)?.getLiveTimeline().getEvents() ?? []
    // Rows also need missed calls. Don't scan every message on each sync.
    let signals = cache.get(timeline)
    if (!signals) {
      signals = timeline.filter(isHistoryEvent)
      cache.set(timeline, signals)
    }
    const entries = new Map(
      callHistory(signals, Date.now(), call.value?.callId, client.value?.getUserId()).map(
        (entry) => [entry.id, entry]
      )
    )
    for (const record of recent.value.values()) {
      if (record.room === room && record.id !== call.value?.callId) {
        const server = entries.get(record.id)
        if (
          server?.result === 'answered' &&
          record.direction === 'inbound' &&
          (record.result === 'micError' || record.result === 'failed') &&
          record.seconds === undefined
        ) {
          // An answer was delivered despite a local error. It may be a
          // different device or a lost acknowledgement. Keep the server row.
          continue
        }
        entries.set(
          record.id,
          server &&
            server.result !== 'incomplete' &&
            record.seconds === undefined &&
            ['missed', 'cancelled', 'declined'].includes(record.result)
            ? server
            : record
        )
      }
    }
    return [...entries.values()].sort((a, b) => b.time - a.time)
  }
  function rowAction(room: string) {
    if (!client.value) return
    const mode = action(room)
    if (!mode || mode === 'checkBlocks') return
    if (mode === 'allow') return 'access'
    const latest = history(room)[0]
    if (
      latest?.result === 'missed' &&
      latest.direction === 'inbound' &&
      viewed.value.get(room) !== latest.id
    )
      return 'history'
  }
  const tor = useTorStore()
  const relations = useUserRelationsStore()
  const answering = ref(false)
  const visible = computed(
    () => !!call.value && (!incoming.value || phase.value !== 'connecting' || answering.value)
  )
  const torOn = () => tor.enabled || torEnabledInStorage()
  let release = () => {}
  let unbind = () => {}
  let result: CallResult | null = null
  let started = 0

  function inspect(room: string) {
    // Matrix models are mutable. SDK state/account-data events invalidate this read.
    void revision.value
    const c = client.value
    if (
      !c?.getDeviceId() ||
      torOn() ||
      typeof window.RTCPeerConnection !== 'function' ||
      !navigator.mediaDevices?.getUserMedia ||
      !c.supportsVoip()
    )
      return null
    const p = audioCallPeer(c, room, (id) => {
      const address = getAddressFromMatrixId(id)
      return !!address && relations.isBlocked(address)
    })
    if (!p) return null
    return { ...p, unchecked: !!getAddressFromMatrixId(p.id) && !relations.blocksLoaded }
  }
  function peer(room: string) {
    const p = inspect(room)
    return p?.unchecked ? null : p
  }
  function eligible(room: string) {
    const p = peer(room)
    return p?.mine && p.theirs ? p : null
  }
  function action(room: string) {
    const p = inspect(room)
    if (!p || !client.value?.isInitialSyncComplete()) return null
    if (p.unchecked) return 'checkBlocks'
    if (p.mine && p.theirs) return 'dial'
    if (p.theirs && p.requestedBy === p.id) return 'allow'
    if (p.mine && p.requestedBy === client.value.getUserId()) return 'pending'
    return 'request'
  }
  async function permission(room: string, choice: AccessChoice, retry?: AccessIssue['retry']) {
    const c = client.value
    const mode = action(room)
    if (
      !c ||
      !mode ||
      mode === 'checkBlocks' ||
      pendingRoom.value ||
      (retry
        ? retry.choice !== choice
        : (choice === 'request' && mode !== 'request') ||
          ((choice === 'allow' || choice === 'decline') && mode !== 'allow'))
    )
      return
    const id = peer(room)?.id
    pendingRoom.value = room
    try {
      const issue = await saveCallAccess(
        c,
        room,
        choice,
        () => client.value === c && !!id && peer(room)?.id === id,
        retry?.version
      )
      if (client.value === c) return issue
    } finally {
      if (client.value === c) pendingRoom.value = ''
    }
  }

  function end(immediate = false) {
    const current = call.value
    if (!current) return
    if (immediate) {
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
    let pc: RTCPeerConnection | undefined
    let sampling = false
    let generation = 0
    let previous: AudioMetrics | undefined
    const iceTransports = new Set<RTCIceTransport>()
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
    const update = () => {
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
        notice.value = final
        const records = new Map(recent.value)
        records.set(next.callId, {
          room: next.roomId,
          id: next.callId,
          direction: inbound ? 'inbound' : 'outbound',
          result: final,
          time,
          seconds: started ? Math.floor((Date.now() - started) / 1000) : undefined,
        })
        if (records.size > 100) records.delete(records.keys().next().value!)
        recent.value = records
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
      if (started && pc && !['connected', 'completed'].includes(pc.iceConnectionState))
        phase.value = 'recovering'
      if (phase.value !== 'connected') {
        routes.value = null
        metrics.value = null
        previous = undefined
      }
    }
    const sample = async () => {
      if (call.value !== next) return
      mic.sync()
      if (started) elapsed.value = Math.floor((Date.now() - started) / 1000)
      if (!pc || sampling || phase.value !== 'connected') return
      sampling = true
      const seq = generation
      try {
        // Partial WebViews can expose stats without exposing ICE events.
        try {
          for (const transceiver of pc.getTransceivers?.() ?? []) {
            const transport = transceiver.sender.transport?.iceTransport
            if (!transport || iceTransports.has(transport)) continue
            transport.addEventListener('selectedcandidatepairchange', ice)
            iceTransports.add(transport)
          }
        } catch {
          /* The polling path still works. */
        }
        const sampleMetrics: AudioMetrics = { sending: {}, receiving: {} }
        const paths = await readAudioCallRoutes(pc, sampleMetrics)
        if (call.value !== next || phase.value !== 'connected' || seq !== generation) return
        routes.value = paths
        const display: AudioMetrics = { sending: {}, receiving: {} }
        for (const dir of ['sending', 'receiving'] as const) {
          const m = sampleMetrics[dir]
          display[dir] = {
            rttMs: m.rttMs,
            jitterMs: m.jitterMs,
            localProtocol: m.localProtocol,
            remoteProtocol: m.remoteProtocol,
            relayProtocol: m.relayProtocol,
            packets: counterDelta(m, previous?.[dir], 'packets'),
            lost: counterDelta(m, previous?.[dir], 'lost'),
          }
        }
        previous = sampleMetrics
        metrics.value = display
        // The history lists routes, not individual ICE candidate types.
        const last = transitions.value[transitions.value.length - 1]
        if (
          (last?.sending !== paths.sending.kind || last?.receiving !== paths.receiving.kind) &&
          (paths.sending.kind !== 'unknown' || paths.receiving.kind !== 'unknown')
        ) {
          transitions.value = [
            ...transitions.value.slice(-7),
            { time: elapsed.value, sending: paths.sending.kind, receiving: paths.receiving.kind },
          ]
        }
      } finally {
        sampling = false
      }
    }
    const ice = () => {
      generation++
      previous = undefined
      metrics.value = null
      routes.value = null
      update()
      void sample()
    }
    const attach = (connection: RTCPeerConnection) => {
      pc = connection
      pc.addEventListener('iceconnectionstatechange', ice)
    }
    const failure = (err: CallError) => {
      result = err.code === CallErrorCode.NoUserMedia ? 'micError' : 'failed'
    }
    next.on(CallEvent.Error, failure)
    next.on(CallEvent.State, update)
    next.on(CallEvent.FeedsChanged, feeds)
    next.on(CallEvent.PeerConnectionCreated, attach)
    const timer = setInterval(() => void sample(), 1000)
    release = () => {
      stopPhoneHold()
      clearInterval(timer)
      clearTimeout(expires)
      iceTransports.forEach((t) => t.removeEventListener('selectedcandidatepairchange', ice))
      pc?.removeEventListener('iceconnectionstatechange', ice)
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
      metrics.value = null
      transitions.value = []
      routes.value = null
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
    const onTimeline = (e: MatrixEvent) => {
      if (!isHistoryEvent(e)) return
      const events = c.getRoom(e.getRoomId()!)?.getLiveTimeline().getEvents()
      if (events) cache.delete(events)
      revision.value++
    }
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
      recent.value = new Map()
      viewed.value.clear()
      shortcut.value = undefined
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
    markViewed: (room: string, id: string) => viewed.value.set(room, id),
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

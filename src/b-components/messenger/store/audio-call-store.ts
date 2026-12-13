import { computed, ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import {
  CallEvent,
  ClientEvent,
  RoomStateEvent,
  type MatrixCall,
  type MatrixClient,
  type MatrixEvent,
} from 'matrix-js-sdk'
import { CallErrorCode, CallState, type CallError } from 'matrix-js-sdk/lib/webrtc/call'
import { useTorStore } from '@/stores/tor-store'
import { torEnabledInStorage, TOR_ENABLED_KEY } from '@/helpers/tor/tor-gate'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { chatUserName, getAddressFromMatrixId } from '../helpers'
import {
  answerCallAccessRequest,
  sendCallAccessRequest,
  setCallPermission,
} from '../services/audio-call/access'
import { useAndroidCallOutputs, useAndroidCallService } from '../services/audio-call/android'
import { audioCallPeer, validAudioInvite } from '../services/audio-call/policy'
import {
  counterDelta,
  readAudioCallRoutes,
  type AudioCallRoutes,
  type AudioMetrics,
} from '../services/audio-call/route'

import { callHistory, type CallResult, type CallRecord } from '../services/audio-call/history'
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
  const muted = ref(false)
  const capturing = ref<string | null>(null)
  const androidOutputs = useAndroidCallOutputs(capturing)
  const backgroundUnavailable = useAndroidCallService(capturing)
  const inviteExpiresAt = ref(0)
  const recording = ref(false)
  const incoming = ref(false)
  const pendingRoom = ref('')
  const revision = ref(0)
  const notice = ref<CallResult | null>(null)
  const recent = shallowRef(new Map<string, CallRecord & { room: string }>())
  function history(room: string) {
    void revision.value
    const timeline = client.value?.getRoom(room)?.getLiveTimeline().getEvents() ?? []
    const entries = new Map(
      callHistory(timeline, Date.now(), call.value?.callId).map((entry) => [entry.id, entry])
    )
    for (const record of recent.value.values()) {
      if (record.room === room) {
        const server = entries.get(record.id)
        entries.set(
          record.id,
          server &&
            record.seconds === undefined &&
            ['missed', 'cancelled', 'declined'].includes(record.result)
            ? server
            : record
        )
      }
    }
    return [...entries.values()].sort((a, b) => b.time - a.time)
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

  function peer(room: string) {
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
    return audioCallPeer(c, room, (id) => {
      const address = getAddressFromMatrixId(id)
      return !!address && (!relations.blocksLoaded || relations.isBlocked(address))
    })
  }
  function eligible(room: string) {
    const p = peer(room)
    return p?.mine && p.theirs ? p : null
  }
  function action(room: string) {
    const p = peer(room)
    if (!p || !client.value?.isInitialSyncComplete()) return null
    if (p.mine && p.theirs) return 'dial'
    if (p.theirs && p.requestedBy === p.id) return 'allow'
    if (p.mine && p.requestedBy === client.value.getUserId()) return 'pending'
    return 'request'
  }
  async function permission(room: string, choice: 'request' | 'allow' | 'decline' | 'revoke') {
    const c = client.value
    const mode = action(room)
    if (
      !c ||
      !mode ||
      pendingRoom.value ||
      (choice === 'request' && mode !== 'request') ||
      ((choice === 'allow' || choice === 'decline') && mode !== 'allow')
    )
      return
    pendingRoom.value = room
    try {
      if (choice === 'request') await sendCallAccessRequest(c, room)
      else if (choice === 'revoke') await setCallPermission(c, room, false)
      else await answerCallAccessRequest(c, room, choice === 'allow')
    } catch {
      if (client.value === c) notice.value = 'failed'
    } finally {
      if (client.value === c) pendingRoom.value = ''
    }
  }

  function end(immediate = false) {
    const current = call.value
    if (!current) return
    if (immediate) {
      // SDK collects final stats asynchronously. Stop direct traffic synchronously.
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

  function track(next: MatrixCall, id: string, name: string, inbound: boolean, remaining?: number) {
    capturing.value = null
    inviteExpiresAt.value = remaining === undefined ? 0 : Date.now() + remaining
    incoming.value = inbound
    peerId.value = id
    peerName.value = chatUserName(id, {}, name)
    phase.value = inbound ? 'connecting' : 'outgoing'
    call.value = next
    elapsed.value = 0
    started = 0
    result = null
    answering.value = false
    muted.value = false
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
      if (next.localUsermediaStream?.getAudioTracks().some((track) => track.readyState === 'live'))
        capturing.value = next.callId
      syncPhoneHold()
      stream.value = next.remoteUsermediaStream ?? null
    }
    const update = () => {
      if (call.value !== next) return
      if (next.state === CallState.Ended) {
        notice.value = result ?? outcome(next, !!started, inbound)
        const records = new Map(recent.value)
        records.set(next.callId, {
          room: next.roomId,
          id: next.callId,
          result: notice.value,
          time,
          seconds: started ? Math.floor((Date.now() - started) / 1000) : undefined,
        })
        if (records.size > 100) records.delete(records.keys().next().value!)
        recent.value = records
        release()
        return
      }
      if (next.state === CallState.Ringing) phase.value = 'incoming'
      else if (next.state === CallState.Connected) {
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
      capturing.value = null
      inviteExpiresAt.value = 0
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
    const admit = (next: MatrixCall, ev: MatrixEvent) => {
      const p = eligible(next.roomId)
      if (!p || !c.isInitialSyncComplete() || !validAudioInvite(ev, p.id, next.roomId)) return false
      if (call.value) {
        // Simultaneous outgoing invites: both ends keep the smaller call ID.
        if (
          incoming.value ||
          call.value.roomId !== next.roomId ||
          phase.value !== 'outgoing' ||
          call.value.callId <= next.callId
        )
          return false
        end(true)
      }
      track(
        next,
        p.id,
        p.name,
        true,
        Math.min(120_000, ev.getContent().lifetime) - ev.getLocalAge()
      )
      return true
    }
    c.acceptCallInvite = admit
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
  async function toggleMute() {
    const next = call.value
    if (!next || phase.value !== 'connected' || androidOutputs.interrupted.value) return
    try {
      const value = await next.setMicrophoneMuted(!muted.value)
      if (call.value === next) muted.value = value
    } catch {
      if (call.value === next) notice.value = 'micError'
    }
  }
  return {
    bind,
    history,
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
    muted,
    recording,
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

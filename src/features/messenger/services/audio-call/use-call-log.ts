import { CallErrorCode } from 'matrix-js-sdk/lib/webrtc/call'
import type { CallResult } from './history'
import { ref, shallowRef, type Ref } from 'vue'
import type { MatrixClient, MatrixCall, MatrixEvent } from 'matrix-js-sdk'
import { callHistory, isHistoryEvent, type CallRecord } from './history'

export function useCallLog(
  client: Ref<MatrixClient | null>,
  call: Ref<MatrixCall | null>,
  revision: Ref<number>,
  action: (room: string) => string | null
) {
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

  function add(record: CallRecord & { room: string }) {
    const records = new Map(recent.value)
    records.set(record.id, record)
    if (records.size > 100) records.delete(records.keys().next().value!)
    recent.value = records
  }
  const onTimeline = (e: MatrixEvent) => {
    if (!isHistoryEvent(e)) return
    const events = client.value?.getRoom(e.getRoomId()!)?.getLiveTimeline().getEvents()
    if (events) cache.delete(events)
    revision.value++
  }

  function clear() {
    recent.value = new Map()
    viewed.value.clear()
    shortcut.value = undefined
  }
  return {
    history,
    rowAction,
    shortcut,
    add,
    clear,
    onTimeline,
    markViewed: (room: string, id: string) => viewed.value.set(room, id),
  }
}

export function outcome(call: MatrixCall, connected: boolean, inbound: boolean): CallResult {
  if (call.hangupReason === CallErrorCode.AnsweredElsewhere) return 'elsewhere'
  if (call.hangupReason === CallErrorCode.InviteTimeout || !call.hangupReason) return 'missed'
  if (call.hangupReason !== CallErrorCode.UserHangup) return 'failed'
  if (connected) return 'ended'
  return inbound || call.hangupParty === 'local' ? 'cancelled' : 'declined'
}

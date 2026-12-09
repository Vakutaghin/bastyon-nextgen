import type { MatrixEvent } from 'matrix-js-sdk'

export type CallResult =
  | 'ended'
  | 'missed'
  | 'declined'
  | 'cancelled'
  | 'elsewhere'
  | 'failed'
  | 'micError'
export interface CallRecord {
  id: string
  time: number
  result: CallResult
  seconds?: number
}

/** Fold signalling visible to this device. A partial timeline can start after the invite. */
export function callHistory(events: MatrixEvent[], now: number, active?: string): CallRecord[] {
  const calls = new Map<
    string,
    { time: number; caller: string; deadline: number; answered: boolean; result?: CallResult }
  >()
  for (const e of events) {
    const type = e.getType()
    if (!['m.call.invite', 'm.call.answer', 'm.call.reject', 'm.call.hangup'].includes(type))
      continue
    const data = e.getContent()
    const id = data.call_id
    if (typeof id !== 'string' || !id || data.conf_id || id === active) continue
    if (type === 'm.call.invite') {
      const sender = e.getSender()
      if (
        !sender ||
        calls.has(id) ||
        !Number.isFinite(data.lifetime) ||
        typeof data.offer?.sdp !== 'string' ||
        !/^m=audio /m.test(data.offer.sdp) ||
        /^m=(?!audio )/m.test(data.offer.sdp)
      )
        continue
      calls.set(id, {
        time: e.getTs(),
        caller: sender,
        deadline: e.getTs() + data.lifetime,
        answered: false,
      })
      continue
    }
    const entry = calls.get(id)
    if (!entry || entry.result) continue
    if (type === 'm.call.answer') entry.answered = true
    else if (type === 'm.call.reject') entry.result = 'declined'
    else if (data.reason === 'ice_failed') entry.result = 'failed'
    else if (entry.answered) entry.result = 'ended'
    else if (data.reason === 'invite_timeout') entry.result = 'missed'
    else entry.result = entry.caller === e.getSender() ? 'cancelled' : 'declined'
  }
  return [...calls]
    .flatMap(([id, entry]) => {
      const result =
        entry.result ?? (!entry.answered && now >= entry.deadline ? 'missed' : undefined)
      return result ? [{ id, time: entry.time, result }] : []
    })
    .reverse()
}

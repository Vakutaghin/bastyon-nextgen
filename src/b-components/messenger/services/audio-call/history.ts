import type { MatrixEvent } from 'matrix-js-sdk'

export type CallResult =
  | 'ended'
  | 'missed'
  | 'noAnswer'
  | 'declined'
  | 'cancelled'
  | 'elsewhere'
  | 'failed'
  | 'busy'
  | 'unavailable'
  | 'incomplete'
  | 'answered'
  | 'micError'
export interface CallRecord {
  id: string
  time: number
  result: CallResult
  direction?: 'inbound' | 'outbound'
  seconds?: number
}

export function isHistoryEvent(e: MatrixEvent) {
  return ['m.call.invite', 'm.call.answer', 'm.call.reject', 'm.call.hangup'].includes(e.getType())
}

interface Signals {
  invite?: MatrixEvent
  answer?: MatrixEvent
  end?: MatrixEvent
}

/** A partial timeline can start after the invite. Fold by ID before deriving
 * direction or result. Only a local connection can confirm duration. */
export function callHistory(
  events: MatrixEvent[],
  now: number,
  active?: string,
  me?: string | null
): CallRecord[] {
  const calls = new Map<string, Signals>()
  for (const e of events) {
    if (!isHistoryEvent(e) || e.status === 'not_sent' || e.status === 'cancelled') continue
    const data = e.getContent()
    const id = data.call_id
    if (typeof id !== 'string' || !id || data.conf_id || id === active) continue
    const entry = calls.get(id) ?? {}
    calls.set(id, entry)
    if (e.getType() === 'm.call.invite') entry.invite ??= e
    else if (e.getType() === 'm.call.answer') entry.answer ??= e
    else if (
      !entry.end ||
      (entry.end.getType() === 'm.call.reject' && entry.answer && e.getType() === 'm.call.hangup')
    )
      entry.end = e
  }
  const records: CallRecord[] = []
  for (const [id, { invite, answer, end }] of calls) {
    const data = invite?.getContent()
    const caller = invite?.getSender()
    const reason = end?.getContent().reason
    if (reason === 'replaced') continue
    if (
      invite &&
      (!caller ||
        !Number.isFinite(data?.lifetime) ||
        data?.lifetime <= 0 ||
        typeof data?.offer?.sdp !== 'string' ||
        !/^m=audio /m.test(data.offer.sdp) ||
        /^m=(?!audio )/m.test(data.offer.sdp))
    )
      continue
    const time = invite?.getTs() ?? answer?.getTs() ?? end?.getTs()
    if (time === undefined) continue
    const outbound = caller ? caller === me : answer ? answer.getSender() !== me : undefined
    const direction = !me || outbound === undefined ? undefined : outbound ? 'outbound' : 'inbound'
    let result: CallResult
    if (!invite) {
      if (!answer || !end || /^m=(?!audio )/m.test(answer.getContent().answer?.sdp ?? '')) continue
      result = 'incomplete'
    } else if (!end) {
      if (now < time + Math.min(data!.lifetime, 120000)) continue
      result = answer ? 'incomplete' : outbound ? 'noAnswer' : 'missed'
    } else if (end.getType() === 'm.call.reject') {
      // A delayed reject from a different device cannot undo an answer.
      result = answer && answer.getTs() <= end.getTs() ? 'incomplete' : 'declined'
    } else if (reason === 'ice_failed') result = 'failed'
    else if (answer) result = 'answered'
    else if (reason === 'invite_timeout') result = outbound ? 'noAnswer' : 'missed'
    else result = caller === end.getSender() ? 'cancelled' : 'declined'
    records.push({ id, time, result, direction })
  }
  return records.sort((a, b) => b.time - a.time)
}

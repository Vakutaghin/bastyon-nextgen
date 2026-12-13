import { MatrixEvent, type MatrixClient } from 'matrix-js-sdk'
import { describe, expect, it } from 'vitest'
import { audioCallPeer, validAudioInvite } from './policy'
import { callHistory } from './history'

const roomId = '!dm:example.invalid'
const me = '@aa:example.invalid'
const peer = '@bb:example.invalid'
const now = Date.now()
const offer = { type: 'offer', sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n' }
function signal(type = 'invite', extra = {}, ts = now, sender = peer) {
  return new MatrixEvent({
    type: 'm.call.' + type,
    sender,
    room_id: roomId,
    origin_server_ts: ts,
    content: { call_id: 'sample', offer, lifetime: 30_000, ...extra },
  })
}
describe('audio calls in a personal room', () => {
  it('requires two joined members, a private DM and an unblocked peer', () => {
    const room = {
      tetatet: true,
      getJoinRule: () => 'invite',
      getMyMembership: () => 'join',
      getInvitedAndJoinedMemberCount: () => 2,
      getJoinedMembers: () => [me, peer].map((userId) => ({ userId })),
      currentState: { getStateEvents: () => null },
    }
    function client(change = {}, ignored: string[] = []) {
      return {
        getRoom: () => ({ ...room, ...change }),
        getUserId: () => me,
        getIgnoredUsers: () => ignored,
      } as unknown as MatrixClient
    }
    expect(audioCallPeer(client(), roomId, () => false)?.id).toBe(peer)
    for (const change of [
      { tetatet: false },
      { getJoinRule: () => 'public' },
      { getMyMembership: () => 'invite' },
      { getJoinedMembers: () => [{ userId: me }] },
      { getInvitedAndJoinedMemberCount: () => 3 },
    ]) {
      expect(audioCallPeer(client(change), roomId, () => false)).toBeNull()
    }
    expect(audioCallPeer(client({}, [peer]), roomId, () => false)).toBeNull()
    expect(audioCallPeer(client(), roomId, (id) => id === peer)).toBeNull()
  })
  it('requires fresh audio-only offers from the actual peer in this room', () => {
    expect(validAudioInvite(signal(), peer, roomId)).toBe(true)
    expect(validAudioInvite(signal(), me, roomId)).toBe(false)
    expect(validAudioInvite(signal(), peer, '!another:example.invalid')).toBe(false)
    expect(validAudioInvite(signal('invite', {}, now - 60_000), peer, roomId)).toBe(false)
    for (const extra of [
      { lifetime: 0 },
      { lifetime: '30000' },
      { call_id: '' },
      { conf_id: 'group' },
      { offer: { ...offer, sdp: offer.sdp + 'm=video 9 RTP/AVP 100' } },
      { offer: { type: 'answer', sdp: offer.sdp } },
    ]) {
      expect(validAudioInvite(signal('invite', extra), peer, roomId)).toBe(false)
    }
  })
  it('shows a single outcome for a call and distinguishes timeout, cancel and rejection', () => {
    const invite = signal()
    expect(callHistory([invite], now)).toEqual([])
    expect(callHistory([invite], now + 30_000)[0]?.result).toBe('missed')
    expect(callHistory([invite, signal('hangup')], now)[0]?.result).toBe('cancelled')
    expect(
      callHistory([invite, signal('reject', {}, now, me), signal('hangup')], now)[0]?.result
    ).toBe('declined')
    const signals = [
      invite,
      signal('candidates'),
      invite,
      signal('answer', {}, now, me),
      signal('hangup'),
    ]
    expect(callHistory(signals, now)).toEqual([{ id: 'sample', time: now, result: 'answered' }])
    expect(callHistory(signals, now, 'sample')).toEqual([])
  })
})

it('does not invent connection or duration for incomplete history and reconciles backfill', () => {
  const answer = signal('answer', {}, now, me)
  const end = signal('hangup')
  const invite = signal()
  expect(callHistory([answer, end], now, undefined, me)).toEqual([
    { id: 'sample', time: now, direction: 'inbound', result: 'incomplete' },
  ])
  expect(callHistory([invite, answer], now + 86400000, undefined, me)[0]?.result).toBe('incomplete')
  expect(callHistory([end, answer, invite], now, undefined, me)[0]?.result).toBe('answered')
  expect(callHistory([invite, signal('hangup', { reason: 'replaced' })], now)).toEqual([])
  expect(callHistory([invite, answer, signal('reject'), end], now, undefined, me)[0]?.result).toBe(
    'answered'
  )
  expect(callHistory([invite], now + 61000, undefined, me)[0]).toMatchObject({
    direction: 'inbound',
    result: 'missed',
  })
  expect(callHistory([invite], now + 61000, undefined, peer)[0]).toMatchObject({
    direction: 'outbound',
    result: 'noAnswer',
  })
})

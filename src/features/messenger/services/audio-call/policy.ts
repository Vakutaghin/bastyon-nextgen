import type { MatrixClient, MatrixEvent } from 'matrix-js-sdk'
import { isTetatetchat } from '../../helpers'
import { readCallPermission } from './access'

/** The peer identity is derived from current room state, never from an invite's display name. */
export function audioCallPeer(
  client: MatrixClient,
  roomId: string,
  blocked: (id: string) => boolean
) {
  const room = client.getRoom(roomId)
  const me = client.getUserId()
  if (
    !me ||
    room?.getMyMembership() !== 'join' ||
    room.getJoinRule() !== 'invite' ||
    room.getInvitedAndJoinedMemberCount() !== 2 ||
    !isTetatetchat(room)
  )
    return null
  const members = room.getJoinedMembers()
  const peer = members.find((m) => m.userId !== me)
  if (
    members.length !== 2 ||
    !members.some((m) => m.userId === me) ||
    !peer ||
    client.getIgnoredUsers().includes(peer.userId) ||
    blocked(peer.userId)
  )
    return null
  const state = room.currentState
  const request = state.getStateEvents('m.room.request_calls_access', '')
  return {
    id: peer.userId,
    name: peer.name,
    mine: readCallPermission(state, me),
    theirs: readCallPermission(state, peer.userId),
    requestedBy: request?.getContent().accepted === null ? request.getSender() : undefined,
  }
}

export function validAudioInvite(event: MatrixEvent, peer: string, room: string) {
  const { call_id, offer, lifetime, conf_id } = event.getContent()
  const age = Math.max(
    event.getLocalAge(),
    event.getAge() === undefined ? Date.now() - event.getTs() : 0
  )
  return (
    event.getSender() === peer &&
    event.getRoomId() === room &&
    !conf_id &&
    typeof call_id === 'string' &&
    call_id.length > 0 &&
    Number.isFinite(lifetime) &&
    age >= -30_000 &&
    age < Math.min(lifetime, 120_000) &&
    offer?.type === 'offer' &&
    typeof offer.sdp === 'string' &&
    /^m=audio /m.test(offer.sdp) &&
    !/^m=(?!audio )/m.test(offer.sdp)
  )
}

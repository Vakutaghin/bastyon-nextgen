import type { MatrixClient, RoomState } from 'matrix-js-sdk'
import { getMatrixId } from '../../helpers'

const permissionType = 'm.room.callsEnabled'
const requestType = 'm.room.request_calls_access'

declare module 'matrix-js-sdk/lib/@types/event' {
  interface StateEvents {
    'm.room.callsEnabled': { enabled: boolean }
    'm.room.request_calls_access': { accepted: boolean | null }
  }
}

// The legacy state key is the localpart. Check the full sender ID too: a
// different room member can have sufficient power to write this same key.
export function readCallPermission(state: RoomState, userId: string): boolean | null {
  const event = state.getStateEvents(permissionType, getMatrixId(userId))
  const enabled = event?.getContent().enabled
  return event?.getSender() === userId && typeof enabled === 'boolean' ? enabled : null
}

export function setCallPermission(client: MatrixClient, roomId: string, enabled: boolean) {
  return client.sendStateEvent(
    roomId,
    permissionType,
    { enabled },
    getMatrixId(client.getSafeUserId())
  )
}

export type AccessChoice = 'request' | 'allow' | 'decline' | 'revoke'
interface AccessVersion {
  permission?: string
  request?: string
}
export interface AccessIssue {
  message: 'accessOn' | 'accessOff' | 'accessChanged' | 'accessUnknown'
  retry?: { choice: AccessChoice; version: AccessVersion }
}

// Read event IDs as well as content. A different device may have changed
// either state key while the dialog was open or an acknowledgement was lost.
async function readAccess(client: MatrixClient, room: string) {
  const events = await client.roomState(room)
  const me = client.getSafeUserId()
  const mine = events.find((e) => e.type === permissionType && e.state_key === getMatrixId(me))
  const shared = events.find((e) => e.type === requestType && e.state_key === '')
  return {
    version: { permission: mine?.event_id, request: shared?.event_id },
    enabled: mine?.sender === me ? mine.content.enabled : undefined,
    response: shared?.sender === me ? shared.content.accepted : undefined,
  }
}

// The shared prompt is for legacy clients. Only the two individual grants
// authorize a call. Never compensate a failed prompt by undoing a grant.
export async function saveCallAccess(
  client: MatrixClient,
  room: string,
  choice: AccessChoice,
  valid: () => boolean,
  retry?: AccessVersion
): Promise<AccessIssue | undefined> {
  const state = client.getRoom(room)?.currentState
  const expected = retry ?? {
    permission: state?.getStateEvents(permissionType, getMatrixId(client.getSafeUserId()))?.getId(),
    request: state?.getStateEvents(requestType, '')?.getId(),
  }
  const enabled = choice === 'request' || choice === 'allow'
  const accepted = choice === 'request' ? null : enabled
  const changed: AccessIssue = { message: 'accessChanged' }
  let permissionId = expected.permission
  try {
    let current = await readAccess(client, room)
    if (
      !valid() ||
      current.version.permission !== permissionId ||
      (choice !== 'revoke' && current.version.request !== expected.request)
    )
      return changed

    if (current.enabled !== enabled) {
      const sent = await setCallPermission(client, room, enabled)
      permissionId = sent.event_id
      if (choice === 'revoke') return
      current = await readAccess(client, room)
    }
    if (choice === 'revoke') return
    if (
      !valid() ||
      current.version.permission !== permissionId ||
      current.enabled !== enabled ||
      current.version.request !== expected.request
    )
      return changed
    if (current.response !== accepted)
      await client.sendStateEvent(room, requestType, { accepted }, '')
  } catch {
    const current = await readAccess(client, room).catch(() => null)
    if (!current) return { message: 'accessUnknown' }
    if (current.enabled === enabled && (choice === 'revoke' || current.response === accepted))
      return
    if (
      !valid() ||
      current.version.request !== expected.request ||
      (current.version.permission !== permissionId && current.enabled !== enabled)
    )
      return changed
    return {
      message: current.enabled === true ? 'accessOn' : 'accessOff',
      retry: { choice, version: current.version },
    }
  }
}

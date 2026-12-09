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

// Requesting allows this peer to call us back. The shared request event is
// for the legacy prompt only. Each participant controls their own permission.
export async function sendCallAccessRequest(client: MatrixClient, roomId: string) {
  await setCallPermission(client, roomId, true)
  await client.sendStateEvent(roomId, requestType, { accepted: null }, '')
}

export async function answerCallAccessRequest(
  client: MatrixClient,
  roomId: string,
  accepted: boolean
) {
  await setCallPermission(client, roomId, accepted)
  await client.sendStateEvent(roomId, requestType, { accepted }, '')
}

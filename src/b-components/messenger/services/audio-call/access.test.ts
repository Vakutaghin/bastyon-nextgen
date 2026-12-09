import { MatrixEvent, RoomState } from 'matrix-js-sdk'
import { describe, expect, it, vi } from 'vitest'
import type { MatrixClient } from 'matrix-js-sdk'
import { answerCallAccessRequest, readCallPermission, sendCallAccessRequest } from './access'

const roomId = '!dm:test.invalid'
const me = '@peer:test.invalid'

describe('legacy call access', () => {
  it('requires an explicit boolean and the full identity of the state author', () => {
    const state = new RoomState(roomId)
    const write = (sender: string, enabled: unknown) =>
      state.setStateEvents([
        new MatrixEvent({
          room_id: roomId,
          type: 'm.room.callsEnabled',
          state_key: 'peer',
          sender,
          content: { enabled },
        }),
      ])
    expect(readCallPermission(state, me)).toBeNull()
    write('@peer:other.invalid', true)
    expect(readCallPermission(state, me)).toBeNull()
    write(me, 'true')
    expect(readCallPermission(state, me)).toBeNull()
    write(me, true)
    expect(readCallPermission(state, me)).toBe(true)
    write(me, false)
    expect(readCallPermission(state, me)).toBe(false)
  })
  it('writes each decision under the signed-in localpart before updating the shared request', async () => {
    const sendStateEvent = vi.fn().mockResolvedValue({})
    const client = { getSafeUserId: () => me, sendStateEvent } as unknown as MatrixClient
    await sendCallAccessRequest(client, roomId)
    await answerCallAccessRequest(client, roomId, false)
    expect(sendStateEvent.mock.calls).toEqual([
      [roomId, 'm.room.callsEnabled', { enabled: true }, 'peer'],
      [roomId, 'm.room.request_calls_access', { accepted: null }, ''],
      [roomId, 'm.room.callsEnabled', { enabled: false }, 'peer'],
      [roomId, 'm.room.request_calls_access', { accepted: false }, ''],
    ])
    sendStateEvent.mockClear().mockRejectedValueOnce(new Error('M_FORBIDDEN'))
    await expect(answerCallAccessRequest(client, roomId, true)).rejects.toThrow('M_FORBIDDEN')
    expect(sendStateEvent).toHaveBeenCalledTimes(1)
  })
})

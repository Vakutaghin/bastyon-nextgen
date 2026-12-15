import { MatrixEvent, RoomState } from 'matrix-js-sdk'
import { describe, expect, it, vi } from 'vitest'
import type { MatrixClient } from 'matrix-js-sdk'
import { readCallPermission, saveCallAccess } from './access'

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
  function fixture() {
    type Event = {
      type: string
      state_key: string
      event_id: string
      sender: string
      content: unknown
    }
    const events = new Map<string, Event>()
    let seq = 0
    const write = async (_room: string, type: string, content: unknown, state_key: string) => {
      const event_id = String(++seq)
      events.set(type, { type, state_key, content, event_id, sender: me })
      return { event_id }
    }
    const sendStateEvent = vi.fn(write)
    const client = {
      getSafeUserId: () => me,
      getRoom: () => ({
        currentState: {
          getStateEvents: (type: string) => ({ getId: () => events.get(type)?.event_id }),
        },
      }),
      roomState: async () => [...events.values()],
      sendStateEvent,
    } as unknown as MatrixClient
    return { client, write, sendStateEvent }
  }
  const valid = () => true
  it.each(['request', 'allow', 'decline'] as const)(
    'retries only the missing %s prompt',
    async (choice) => {
      const { client, write, sendStateEvent } = fixture()
      sendStateEvent.mockImplementationOnce(write).mockRejectedValueOnce(Error())
      const result = await saveCallAccess(client, roomId, choice, valid)
      expect(result?.message).toBe(choice === 'decline' ? 'accessOff' : 'accessOn')
      expect(result?.retry?.choice).toBe(choice)
      await expect(
        saveCallAccess(client, roomId, choice, valid, result!.retry!.version)
      ).resolves.toBeUndefined()
      expect(sendStateEvent.mock.calls.map((call) => call[1])).toEqual([
        'm.room.callsEnabled',
        'm.room.request_calls_access',
        'm.room.request_calls_access',
      ])
      expect(sendStateEvent.mock.calls[2]).toEqual([
        roomId,
        'm.room.request_calls_access',
        { accepted: choice === 'request' ? null : choice === 'allow' },
        '',
      ])
    }
  )
  it('does not send the prompt after a failed first write', async () => {
    const { client, sendStateEvent } = fixture()
    sendStateEvent.mockRejectedValueOnce(Error())
    expect((await saveCallAccess(client, roomId, 'request', valid))?.message).toBe('accessOff')
    expect(sendStateEvent).toHaveBeenCalledExactlyOnceWith(
      roomId,
      'm.room.callsEnabled',
      { enabled: true },
      'peer'
    )
  })
  it.each(['request', 'allow', 'decline'] as const)(
    'reconciles lost acknowledgements for %s',
    async (choice) => {
      for (const second of [false, true]) {
        const { client, write, sendStateEvent } = fixture()
        if (second) sendStateEvent.mockImplementationOnce(write)
        sendStateEvent.mockImplementationOnce(async (...args) => {
          await write(...args)
          throw Error()
        })
        const result = await saveCallAccess(client, roomId, choice, valid)
        if (second) expect(result).toBeUndefined()
        else {
          expect(result?.retry).toBeDefined()
          await saveCallAccess(client, roomId, choice, valid, result!.retry!.version)
        }
        expect(sendStateEvent).toHaveBeenCalledTimes(2)
      }
    }
  )
  it.each(['m.room.callsEnabled', 'm.room.request_calls_access'])(
    'does not overwrite a newer %s on retry',
    async (type) => {
      const { client, write, sendStateEvent } = fixture()
      sendStateEvent.mockImplementationOnce(write).mockRejectedValueOnce(Error())
      const issue = await saveCallAccess(client, roomId, 'request', valid)
      await write(
        roomId,
        type,
        { enabled: false, accepted: false },
        type === 'm.room.callsEnabled' ? 'peer' : ''
      )
      const result = await saveCallAccess(client, roomId, 'request', valid, issue!.retry!.version)
      expect(result).toEqual({ message: 'accessChanged' })
      expect(sendStateEvent).toHaveBeenCalledTimes(2)
    }
  )
})

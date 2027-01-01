import { matrix, ROOM } from '../sending-fixture'
import { it, expect, vi } from 'vitest'
import type { Message } from '../../../types'
import { deliveryMarker } from '../../../services/matrix-service/delivery'
import { txnState, duplicateRisk, dispatching, noteFailure } from '../txn-state'

const txn = 'bst.10000000-0000-4000-a000-000000000001'
it('only a matching server event from this user resolves a delivery across devices', () => {
  let sender = '@peer:host'
  const event = {
    getId: () => '$real',
    getSender: () => sender,
    getContent: () => deliveryMarker(txn),
  }
  const room = { ...matrix.getRoom(), getLiveTimeline: () => ({ getEvents: () => [event] }) }
  matrix.getRoom.mockReturnValue(room)
  expect(txnState(ROOM, txn)).toEqual({ kind: 'unknown' })
  sender = '@me:host'
  expect(txnState(ROOM, txn)).toEqual({ kind: 'delivered', eventId: '$real' })
  expect(deliveryMarker('m123.1')).toBeUndefined()
})
it('distinguishes an HTTP refusal from a lost response on another device', () => {
  const message = {} as Message
  let device = 'first'
  const client = { getUserId: () => '@me:host', getDeviceId: () => device }
  const spy = vi.spyOn(matrix, 'getClient').mockReturnValue(client)
  try {
    dispatching(message, txn)
    noteFailure(message, { httpStatus: 504 })
    expect(duplicateRisk(message, true)).toBe(false)
    expect(duplicateRisk(message, false)).toBe(true)
    device = 'second'
    expect(duplicateRisk(message, true)).toBe(true)
    noteFailure(message, { httpStatus: 403 })
    expect(duplicateRisk(message, true)).toBe(false)
  } finally {
    spy.mockRestore()
  }
})

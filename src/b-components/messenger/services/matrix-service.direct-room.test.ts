// Новый личный чат: комната отдаётся, когда синк принёс и собеседника. Синк
// может принести её посреди создания — с именем и алиасом, но без приглашения,
// и первое сообщение уходило групповым ключом для одного отправителя.

import { describe, expect, it, vi } from 'vitest'

import { tetatetid, getMatrixId } from '../helpers'
import { MatrixService } from './matrix-service'

const ME = '@50416c696365:matrix.pocketnet.app'
const BOB = '@50426f62:matrix.pocketnet.app'

/** Комната, какой её видит клиент по мере синка: участники и наше вступление. */
function roomWith(members: Record<string, string>) {
  return {
    name: `#${tetatetid(getMatrixId(ME), getMatrixId(BOB))}`,
    currentState: {
      getMembers: () =>
        Object.entries(members).map(([userId, membership]) => ({ userId, membership })),
    },
    getInvitedAndJoinedMemberCount: () =>
      Object.values(members).filter((s) => s === 'join' || s === 'invite').length,
    getMyMembership: () => members[ME] ?? 'leave',
    getMember: (id: string) => (members[id] ? { membership: members[id] } : null),
  }
}

describe('MatrixService.waitForMember', () => {
  it('собеседник приглашён или вступил, мы вступили — true', async () => {
    const members: Record<string, string> = { [ME]: 'join' }
    setTimeout(() => (members[BOB] = 'invite'), 30)
    await expect(MatrixService.waitForMember(() => roomWith(members), BOB, 1000, 5)).resolves.toBe(
      true
    )
    await expect(
      MatrixService.waitForMember(() => roomWith({ [ME]: 'join', [BOB]: 'join' }), BOB, 30, 5)
    ).resolves.toBe(true)
  })

  it('собеседника нет, мы не вступили или комнаты нет — false, без исключений', async () => {
    await expect(
      MatrixService.waitForMember(() => roomWith({ [ME]: 'join' }), BOB, 30, 5)
    ).resolves.toBe(false)
    await expect(
      MatrixService.waitForMember(() => roomWith({ [ME]: 'invite', [BOB]: 'join' }), BOB, 30, 5)
    ).resolves.toBe(false)
    await expect(
      MatrixService.waitForMember(() => roomWith({ [ME]: 'join', [BOB]: 'leave' }), BOB, 30, 5)
    ).resolves.toBe(false)
    await expect(MatrixService.waitForMember(() => null, BOB, 30, 5)).resolves.toBe(false)
  })
})

describe('MatrixService.createDirectRoom', () => {
  function serviceWith(members: Record<string, string>) {
    const client = {
      getUserId: () => ME,
      getDomain: () => 'matrix.pocketnet.app',
      invite: vi.fn(async () => {
        members[BOB] = 'invite'
      }),
      joinRoom: vi.fn(async () => ({ roomId: '!existing:host' })),
      createRoom: vi.fn(async () => ({ room_id: '!new:matrix.pocketnet.app' })),
      getRoom: vi.fn(() => roomWith(members)),
    }
    const svc = new MatrixService()
    ;(svc as unknown as { client: typeof client }).client = client
    return { svc, client }
  }

  it('синк принёс комнату без приглашения — ответ ждёт собеседника в комнате', async () => {
    const members: Record<string, string> = { [ME]: 'join' }
    const { svc, client } = serviceWith(members)
    let roomId: string | null | undefined
    const creating = svc.createDirectRoom(BOB).then((id) => (roomId = id))
    await vi.waitFor(() => expect(client.createRoom).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(roomId).toBeUndefined()

    members[BOB] = 'invite'
    await creating
    expect(roomId).toBe('!new:matrix.pocketnet.app')
    expect(client.createRoom).toHaveBeenCalledWith(
      expect.objectContaining({ invite: [BOB], is_direct: true })
    )
  })

  it('по явному запросу приглашает вышедшего собеседника в ту же комнату', async () => {
    const { svc, client } = serviceWith({ [ME]: 'join', [BOB]: 'leave' })
    await expect(svc.reinviteDirectPeer('!old:host', BOB)).resolves.toBe(true)
    await expect(svc.reinviteDirectPeer('!old:host', BOB)).resolves.toBe(false)
    expect(client.invite.mock.calls).toEqual([['!old:host', BOB]])
    expect(client.createRoom).not.toHaveBeenCalled()
  })

  it('комната уже полная — без ожидания', async () => {
    const { svc } = serviceWith({ [ME]: 'join', [BOB]: 'invite' })
    const started = Date.now()
    await expect(svc.createDirectRoom(BOB)).resolves.toBe('!new:matrix.pocketnet.app')
    expect(Date.now() - started).toBeLessThan(100)
  })
  it('занятый алиас: вступаем, даже если в локальном синке ещё нет комнаты', async () => {
    const { svc, client } = serviceWith({ [ME]: 'join', [BOB]: 'join' })
    client.createRoom.mockRejectedValueOnce({ errcode: 'M_ROOM_IN_USE' })
    await expect(svc.createDirectRoom(BOB)).resolves.toBe('!existing:host')
    expect(client.joinRoom).toHaveBeenCalledWith(
      `#${tetatetid(getMatrixId(ME), getMatrixId(BOB))}:matrix.pocketnet.app`
    )
    expect(client.getRoom).toHaveBeenCalledWith('!existing:host')
  })

  it('отказ во вступлении не создаёт новых комнат', async () => {
    const { svc, client } = serviceWith({})
    client.createRoom.mockRejectedValueOnce({ errcode: 'M_ROOM_IN_USE' })
    client.joinRoom.mockRejectedValueOnce({ errcode: 'M_FORBIDDEN' })
    await expect(svc.createDirectRoom(BOB)).rejects.toMatchObject({ errcode: 'M_FORBIDDEN' })
    expect(client.createRoom).toHaveBeenCalledTimes(1)
  })

  it('сбой сети при создании не вызывает вступления', async () => {
    const { svc, client } = serviceWith({})
    client.createRoom.mockRejectedValueOnce(new TypeError('offline'))
    await expect(svc.createDirectRoom(BOB)).rejects.toThrow('offline')
    expect(client.joinRoom).not.toHaveBeenCalled()
  })

  it('третий участник исключает отправку первого личного сообщения', async () => {
    const getRoom = () => roomWith({ [ME]: 'join', [BOB]: 'join', '@63:host': 'invite' })
    await expect(MatrixService.waitForMember(getRoom, BOB, 25, 5)).resolves.toBe(false)
  })
})

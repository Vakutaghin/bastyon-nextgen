import { it, expect, vi } from 'vitest'
import type { MatrixClient, Room } from 'matrix-js-sdk'
import { matrixId } from '@nextgen/messenger/direct'
import { trio, prepareGroup, requireGroup, groupInfo } from '@nextgen/messenger/group'

function fixture() {
  const domain = 'matrix.example'
  const peers = ['P' + '2'.repeat(33), 'P' + '3'.repeat(33)]
  const me = matrixId('P' + '1'.repeat(33), domain)
  const users = [me, ...peers.map((p) => matrixId(p, domain))].map((userId) => ({
    userId,
    membership: 'join',
  }))
  let policy = 'invite'
  let state: Record<string, unknown> = {}
  const room = {
    roomId: '!deal',
    getMyMembership: () => users[0]!.membership,
    currentState: { getMembers: () => users, getStateEvents: () => ({ getContent: () => state }) },
    getMember: (id: string) => users.find((u) => u.userId === id),
    getJoinRule: () => policy,
    getInvitedAndJoinedMemberCount: () => users.filter((m) => m.membership !== 'leave').length,
  } as unknown as Room
  const invite = vi.fn(async (_: string, id: string) => {
    users.find((m) => m.userId === id)!.membership = 'invite'
  })
  const createRoom = vi.fn(async () => ({ room_id: '!deal' }))
  const client = {
    getDomain: () => domain,
    getUserId: () => me,
    getRooms: () => [room],
    getRoom: () => room,
    createRoom,
    invite,
  } as unknown as MatrixClient
  const expected = trio(client, peers, 'deal-one')
  state = { 'com.barteron.group': expected }
  return {
    client,
    users,
    room,
    expected,
    me,
    invite,
    createRoom,
    peers,
    publicRoom: () => {
      policy = 'public'
    },
  }
}
it('binds to three exact participants and one deal, including before a reply', async () => {
  const { client, users, room, expected, me, createRoom, peers, publicRoom } = fixture()
  expect(() => trio(client, [peers[0]!, peers[0]!], 'one')).toThrow()
  expect(groupInfo(room, me, trio(client, peers, 'another'))).toBeNull()
  expect(await prepareGroup(client, expected, vi.fn())).toBe('!deal')
  users.push({ userId: '@extra:matrix.example', membership: 'leave' })
  expect(() => requireGroup(client, '!deal', expected)).toThrow()
  await expect(prepareGroup(client, expected, vi.fn())).rejects.toThrow('chat_not_ready')
  expect(createRoom).not.toHaveBeenCalled()
  users.pop()
  publicRoom()
  expect(() => requireGroup(client, '!deal', expected)).toThrow()
})
it('requires explicit reinvitation, never replaces a departed peer or sends before resync', async () => {
  const { client, users, expected, invite } = fixture()
  users[1]!.membership = 'leave'
  await expect(prepareGroup(client, expected, vi.fn())).rejects.toThrow('chat_reinvite')
  expect(invite).not.toHaveBeenCalled()
  const [a, b] = await Promise.all(
    [true, true].map((v) => prepareGroup(client, expected, vi.fn(), v))
  )
  expect(a).toBe(b)
  expect(invite).toHaveBeenCalledTimes(1)
  expect(invite).toHaveBeenCalledWith('!deal', users[1]!.userId)
  users[1]!.membership = 'ban'
  expect(() => requireGroup(client, '!deal', expected)).toThrow()
})

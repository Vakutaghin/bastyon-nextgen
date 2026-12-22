import { afterEach, expect, it, vi } from 'vitest'
import { findExistingRoomByAddress } from './room-helpers'
import { matrixService } from './services/matrix-service'
import { tetatetid } from './helpers'

const me = '@61:matrix.pocketnet.app'
const peer = '@62:matrix.pocketnet.app'
const name = `#${tetatetid('61', '62')}`

function invite(roomId: string, time: number, sender = peer, direct = true) {
  return {
    roomId,
    getMyMembership: () => 'invite',
    getMember: () => ({
      events: {
        member: {
          getSender: () => sender,
          getContent: () => ({ is_direct: direct }),
          getTs: () => time,
        },
      },
    }),
  }
}

function rooms(items: ReturnType<typeof matrixService.getRooms>) {
  vi.spyOn(matrixService, 'getRooms').mockReturnValue(items)
  vi.spyOn(matrixService, 'getClient').mockReturnValue({ getUserId: () => me })
}

afterEach(() => vi.restoreAllMocks())

it('находит свежее личное приглашение по отправителю даже без списка участников', async () => {
  rooms([
    invite('!older', 1),
    invite('!new', 2),
    invite('!group', 3, peer, false),
    invite('!other', 4, '@63:matrix.pocketnet.app'),
  ])
  expect(await findExistingRoomByAddress('b')).toBe('!new')
})

it('занятый алиас без собеседника не перекрывает существующую личную переписку', async () => {
  const members = [
    { userId: me, membership: 'join' },
    { userId: peer, membership: 'join' },
  ]
  rooms([
    {
      ...invite('!unrelated', 9, '@63:matrix.pocketnet.app'),
      getCanonicalAlias: () => name + ':matrix.pocketnet.app',
    },
    invite('!invite', 1),
    {
      roomId: '!joined',
      name,
      getMyMembership: () => 'join',
      getInvitedAndJoinedMemberCount: () => 2,
      getJoinedMembers: () => members,
      currentState: { getMembers: () => members },
    },
  ])
  expect(await findExistingRoomByAddress('b')).toBe('!joined')
})

it('при открытии из профиля выбирает последнее приглашение по времени сервера, а не по ID комнаты', async () => {
  const items = ['!z', '!a'].map((roomId) => {
    const member = {
      getSender: () => peer,
      getContent: () => ({ membership: 'invite', is_direct: true }),
      getTs: () => undefined,
    }
    return {
      roomId,
      getMyMembership: () => 'invite',
      getInvitedAndJoinedMemberCount: () => 2,
      getMember: () => ({ events: { member } }),
    }
  })
  const client = {
    getSyncState: () => 'SYNCING',
    getUserId: () => me,
    getRoom: (id: string) => items.find((room) => room.roomId === id),
    http: {
      authedRequest: vi.fn(async () => ({
        rooms: items.map(({ roomId }, i) => ({
          room_id: roomId,
          membership: 'invite',
          invite: { sender: peer, state_key: me, origin_server_ts: i + 1 },
        })),
      })),
    },
  }
  vi.spyOn(matrixService, 'getClient').mockReturnValue(client)
  vi.spyOn(matrixService, 'getRooms').mockReturnValue(items)
  expect(await findExistingRoomByAddress('b', true)).toBe('!a')
  expect(await findExistingRoomByAddress('b')).toBe('!a')
  expect(client.http.authedRequest).toHaveBeenCalledTimes(1)
})

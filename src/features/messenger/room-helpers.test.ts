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

it('находит свежее личное приглашение по отправителю даже без списка участников', () => {
  rooms([
    invite('!older', 1),
    invite('!new', 2),
    invite('!group', 3, peer, false),
    invite('!other', 4, '@63:matrix.pocketnet.app'),
  ])
  expect(findExistingRoomByAddress('b')).toBe('!new')
})

it('занятый алиас без собеседника не перекрывает существующую личную переписку', () => {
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
  expect(findExistingRoomByAddress('b')).toBe('!joined')
})

import { expect, it, vi } from 'vitest'
import type { MatrixClient } from 'matrix-js-sdk'
import type { Dialog } from '../types'
import { declineOlderDirectInvite, olderDirectInvites, resolveInviteTimes } from './direct-invites'

const sender = '@62:test'
function invite(id: string, createdAt: number): Dialog {
  return {
    id,
    createdAt,
    invite: { by: sender },
    partner: { id: sender, name: 'Peer' },
    unreadCount: 1,
  }
}

it('один актуальный личный запрос во всех разделах, независимо от порядка комнат', () => {
  const old = invite('!old', 12)
  const latest = invite('!new', 33)
  const group = { ...old, id: '!group', group: { memberCount: 3, previewIds: [] } }
  const joined = { ...old, id: '!joined', invite: undefined }
  const other = {
    ...old,
    id: '!other',
    partner: { id: '@62:other', name: 'Peer' },
    invite: { by: '@62:other' },
  }
  expect([...olderDirectInvites([latest, group, other, old, joined])]).toEqual([[old.id, latest]])
})

it('отклоняет только старое подтвержденное личное приглашение, один раз за запрос', async () => {
  const latest = invite('!new', 33)
  let membership = 'invite'
  let direct = true
  const leave = vi.fn(async () => {})
  const client = {
    getUserId: () => '@61:test',
    leave,
    getRoom: (id: string) => ({
      getMyMembership: () => (id === '!new' ? 'invite' : membership),
      getInvitedAndJoinedMemberCount: () => 2,
      getCanonicalAlias: () => null,
      getMember: () => ({
        events: {
          member: {
            getSender: () => sender,
            getTs: () => (id === '!new' ? 33 : 12),
            getContent: () => ({ membership: 'invite', is_direct: direct }),
          },
        },
      }),
    }),
  } as unknown as MatrixClient
  await Promise.all([
    declineOlderDirectInvite(client, '!old', latest),
    declineOlderDirectInvite(client, '!old', latest),
  ])
  expect(leave.mock.calls).toEqual([['!old']])
  membership = 'join'
  await declineOlderDirectInvite(client, '!old', latest)
  membership = 'invite'
  direct = false
  await declineOlderDirectInvite(client, '!old', latest)
  expect(leave).toHaveBeenCalledTimes(1)
})

it('у stripped state получает время приглашений у сервера и отклоняет действительно старое', async () => {
  const own = '@61:test'
  const old = invite('!z', 0),
    fresh = invite('!a', 0)
  const event = () => ({
    getTs: () => undefined,
    getContent: () => ({ membership: 'invite', is_direct: true }),
    getSender: () => sender,
  })
  const events = new Map([
    [old.id, event()],
    [fresh.id, event()],
  ])
  const client = {
    getUserId: () => own,
    leave: vi.fn(async () => {}),
    getRoom: (id: string) => ({
      getMyMembership: () => 'invite',
      getInvitedAndJoinedMemberCount: () => 2,
      getMember: () => ({ events: { member: events.get(id) } }),
    }),
    http: {
      authedRequest: vi.fn(async () => ({
        rooms: [
          [old.id, 1],
          [fresh.id, 2],
        ].map(([room_id, origin_server_ts]) => ({
          room_id,
          membership: 'invite',
          invite: { sender, state_key: own, origin_server_ts },
        })),
      })),
    },
  }
  const sdk = client as unknown as MatrixClient
  await resolveInviteTimes(sdk, [old, fresh])
  expect([...olderDirectInvites([old, fresh])]).toEqual([[old.id, fresh]])
  await resolveInviteTimes(sdk, [fresh, old])
  await declineOlderDirectInvite(sdk, old.id, fresh)
  expect(client.http.authedRequest).toHaveBeenCalledTimes(1)
  expect(client.leave).toHaveBeenCalledWith(old.id)
})

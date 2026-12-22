import type { MatrixClient, Room } from 'matrix-js-sdk'
import CryptoJS from 'crypto-js'
import { addressOf, matrixId } from './direct'

const marker = 'com.barteron.group'
const fail = () => new Error('chat_not_ready')
export type Trio = { ids: string[]; topic: string }

export function trio(client: MatrixClient, addresses: string[], context: unknown): Trio {
  const me = client.getUserId()
  const domain = client.getDomain()
  if (
    !me ||
    !domain ||
    addresses.length !== 2 ||
    addresses.some((a) => !/^[1-9A-HJ-NP-Za-km-z]{26,36}$/.test(a)) ||
    typeof context !== 'string' ||
    !context ||
    context.length > 512
  )
    throw fail()
  const ids = [me, ...addresses.map((a) => matrixId(a, domain))].sort()
  if (new Set(ids).size !== 3) throw fail()
  return { ids, topic: CryptoJS.SHA256(context).toString() }
}

// Creation state is immutable. A matching room title or an overlapping member list is insufficient.
export function groupInfo(room: Room | null, me: string, expected?: Trio) {
  const creation = room?.currentState.getStateEvents?.('m.room.create', '')
  const group = creation?.getContent()?.[marker] as Trio | undefined
  const domain = me.slice(me.indexOf(':') + 1)
  if (
    !room ||
    !group ||
    !/^[a-f0-9]{64}$/.test(group.topic) ||
    !Array.isArray(group.ids) ||
    group.ids.length !== 3 ||
    new Set(group.ids).size !== 3 ||
    !group.ids.includes(me) ||
    group.ids.some(
      (id) => typeof id !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{26,36}$/.test(addressOf(id, domain))
    ) ||
    (expected &&
      (expected.topic !== group.topic || !expected.ids.every((id) => group.ids.includes(id))))
  )
    return null
  const state = room.getMyMembership()
  const members = room.currentState.getMembers()
  if (
    members.some(
      (m) =>
        !group.ids.includes(m.userId) || !['invite', 'join', 'leave'].includes(m.membership ?? '')
    )
  )
    return null
  if (
    state === 'invite' &&
    group.ids.includes(room.getMember(me)?.events.member?.getSender() ?? '')
  )
    return { ...group, state: 'incoming' as const, departed: [] as string[] }
  if (
    state !== 'join' ||
    room.getJoinRule() !== 'invite' ||
    members.length !== 3 ||
    room.getMember(me)?.membership !== 'join'
  )
    return null
  const departed = members.filter((m) => m.membership === 'leave').map((m) => m.userId)
  if (room.getInvitedAndJoinedMemberCount() !== 3 - departed.length) return null
  return {
    ...group,
    state: departed.length ? ('departed' as const) : ('active' as const),
    departed,
  }
}

export function requireGroup(client: MatrixClient, id: string, expected: Trio) {
  if (groupInfo(client.getRoom(id), client.getUserId() ?? '', expected)?.state !== 'active')
    throw fail()
}

const jobs = new WeakMap<MatrixClient, Map<string, Promise<string>>>()
export async function prepareGroup(
  client: MatrixClient,
  expected: Trio,
  check: () => void,
  reinvite = false,
  roomId?: string
) {
  check()
  const me = client.getUserId()!
  const queue = jobs.get(client) ?? new Map<string, Promise<string>>()
  jobs.set(client, queue)
  const key = JSON.stringify([expected.topic, expected.ids, roomId])
  async function run() {
    const rooms = client.getRooms().filter((r) => !roomId || r.roomId === roomId)
    const matches = rooms.flatMap((room) => {
      const info = groupInfo(room, me, expected)
      return info ? [{ room, info }] : []
    })
    if (matches.length > 1 || (!matches.length && roomId)) throw fail()
    const found = matches[0]
    let id = found?.room.roomId
    if (!found) {
      // Never create a replacement during partial sync or after a change of roster.
      if (
        rooms.some(
          (r) =>
            r.currentState.getStateEvents?.('m.room.create', '')?.getContent()?.[marker]?.topic ===
            expected.topic
        )
      )
        throw fail()
      const result = await client.createRoom({
        invite: expected.ids.filter((id) => id !== me),
        is_direct: false,
        visibility: 'private',
        preset: 'private_chat',
        name: 'Barteron',
        room_alias_name:
          'barteron-' + CryptoJS.SHA256(JSON.stringify([expected.topic, expected.ids])).toString(),
        creation_content: { [marker]: expected },
        power_level_content_override: { events: { 'm.room.encryption': 0 }, invite: 0 },
      } as Parameters<MatrixClient['createRoom']>[0])
      id = result.room_id
    } else if (found.info.state === 'incoming') await client.joinRoom(found.room.roomId)
    else if (found.info.state === 'departed') {
      if (!reinvite) throw new Error('chat_reinvite')
      for (const peer of found.info.departed) {
        check()
        if (!groupInfo(found.room, me, expected)?.departed.includes(peer)) throw fail()
        await client.invite(found.room.roomId, peer)
      }
    }
    if (!id) throw fail()
    const until = Date.now() + 15000
    do {
      check()
      const room = client.getRoom(id)
      if (room?.getMyMembership() === 'join') {
        await room.loadMembersIfNeeded?.()
        check()
        if (groupInfo(room, me, expected)?.state === 'active') return id
        if (room.currentState.getMembers().some((m) => !expected.ids.includes(m.userId)))
          throw fail()
      }
      await new Promise((resolve) => setTimeout(resolve, 150))
    } while (Date.now() < until)
    throw fail()
  }
  const job = queue.get(key) ?? run().finally(() => queue.delete(key))
  queue.set(key, job)
  const id = await job
  check()
  requireGroup(client, id, expected)
  return id
}

// Replies composed in the main Bastyon messenger obey the same roster as the initial message.
export function groupReply(client: MatrixClient | null, id: string, current: () => boolean) {
  const room = client?.getRoom?.(id)
  if (
    !client ||
    !room?.currentState?.getStateEvents?.('m.room.create', '')?.getContent?.()?.[marker]
  )
    return
  const group = groupInfo(room, client.getUserId() ?? '')
  if (!group) throw fail()
  return {
    ids: group.ids,
    check() {
      if (!current()) throw fail()
      requireGroup(client, id, group)
    },
  }
}

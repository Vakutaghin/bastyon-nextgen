import type { PcryptoService, User } from './pcrypto'
import { addressToHex, hexToAddress } from './address-codec'

import CryptoJS from 'crypto-js'
import type { MatrixClient, Room } from 'matrix-js-sdk'
export const getMatrixId = (userId: string): string => {
  if (!userId) return ''
  return userId.split(':')[0]?.replace('@', '') || ''
}

/**
 * Вычисляет ID тет-а-тет комнаты из двух пользовательских ID.
 * Используется для определения DM-комнат.
 */
export const tetatetid = (user1: string, user2: string): string | null => {
  if (!user1 || !user2 || user1 === user2) return null
  const id1 = parseInt(user1, 16)
  const id2 = parseInt(user2, 16)
  if (Number.isNaN(id1) || Number.isNaN(id2)) return null
  const seed = 2
  const id = id1 * id2 * seed
  return CryptoJS.SHA224(id.toString()).toString(CryptoJS.enc.Hex)
}

export const matrixId = (address: string, domain: string) =>
  '@' + addressToHex(address).toLowerCase() + ':' + domain
export function addressOf(id: string, domain: string) {
  const address = hexToAddress(getMatrixId(id))
  return address && matrixId(address, domain) === id ? address : ''
}

export function directPeer(room: Room | null, me: string) {
  if (!room || !me) return null
  const membership = room.getMyMembership()
  const members = room.currentState.getMembers()
  const mine = room.getMember(me)
  const incoming = membership === 'invite'
  if (!mine || mine.membership !== membership || (!incoming && membership !== 'join')) return null
  const invite = mine.events?.member
  const peer = incoming
    ? invite?.getSender()
    : members.find((member) => member.userId !== me)?.userId
  if (!peer || peer === me || members.some((m) => m.userId !== me && m.userId !== peer)) return null
  const other = room.getMember(peer)
  const alias = tetatetid(getMatrixId(me), getMatrixId(peer))
  const marked =
    alias &&
    (room.name === '#' + alias || room.getCanonicalAlias?.()?.split(':')[0] === '#' + alias)
  if (
    !marked &&
    mine.getDMInviter?.() !== peer &&
    other?.getDMInviter?.() !== me &&
    !(incoming && invite?.getContent().is_direct === true)
  )
    return null
  if (incoming) return { peer, state: 'incoming' as const }
  if (members.length !== 2 || !other) return null
  if (other.membership === 'leave') return { peer, state: 'departed' as const }
  if (
    !['join', 'invite'].includes(other.membership ?? '') ||
    room.getInvitedAndJoinedMemberCount() !== 2
  )
    return null
  return { peer, state: 'active' as const }
}

export function requireDirect(client: MatrixClient, id: string, peer: string) {
  const info = directPeer(client.getRoom(id), client.getUserId() ?? '')
  if (info?.peer !== peer || info.state !== 'active') throw new Error('chat_not_ready')
}

export async function createPrivateRoom(client: MatrixClient, peer: string, domain: string) {
  const alias = tetatetid(getMatrixId(client.getUserId() ?? ''), getMatrixId(peer))
  if (!alias) throw new Error('chat_no_users')
  try {
    const res = await client.createRoom({
      invite: [peer],
      is_direct: true,
      preset: 'trusted_private_chat',
      visibility: 'private',
      room_alias_name: alias,
      name: '#' + alias,
    } as Parameters<MatrixClient['createRoom']>[0])
    return res.room_id || (res as { roomId?: string }).roomId || ''
  } catch (error) {
    if ((error as { errcode?: string })?.errcode !== 'M_ROOM_IN_USE') throw error
    return (await client.joinRoom('#' + alias + ':' + domain)).roomId
  }
}

// One operation per client and peer. A new visit always rechecks its own grant.
const pending = new WeakMap<MatrixClient, Map<string, Promise<string>>>()
export async function prepareDirect(
  client: MatrixClient,
  peer: string,
  check: () => void,
  find: () => Promise<string | null>,
  reinvite = false
) {
  check()
  const me = client.getUserId()
  if (!me || me === peer) throw new Error('chat_no_users')
  const pendingByPeer = pending.get(client) ?? new Map<string, Promise<string>>()
  pending.set(client, pendingByPeer)
  async function prepare() {
    let id = await find()
    check()
    if (!id) id = await createPrivateRoom(client, peer, client.getDomain()!)
    else {
      const info = directPeer(client.getRoom(id), me!)
      if (info?.peer !== peer) throw new Error('chat_not_ready')
      if (info.state === 'incoming') await client.joinRoom(id)
      if (info.state === 'departed') {
        if (!reinvite) throw new Error('chat_reinvite')
        await client.invite(id, peer)
      }
    }
    if (!id) throw new Error('chat_create_room_failed')
    const deadline = Date.now() + 15000
    for (;;) {
      check()
      const room = client.getRoom(id)
      if (room?.getMyMembership() === 'join') {
        await room.loadMembersIfNeeded?.()
        check()
        const info = directPeer(room, me!)
        if (info?.peer === peer && info.state === 'active') return id
        if (room.currentState.getMembers().some((m) => m.userId !== peer && m.userId !== me))
          throw new Error('chat_not_ready')
      }
      if (Date.now() >= deadline) throw new Error('chat_not_ready')
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
  }
  let job = pendingByPeer.get(peer)
  if (!job) {
    job = prepare().finally(() => pendingByPeer.delete(peer))
    pendingByPeer.set(peer, job)
  }
  const id = await job
  check()
  requireDirect(client, id, peer)
  return id
}

export async function encryptedText(
  service: Pick<PcryptoService, 'encryptKey'>,
  text: string,
  users: User[],
  block: number
) {
  const version = 2
  const sealed = await service.encryptKey(text, users, block, version)
  return { body: sealed.keys, block: sealed.block, version }
}

// Forta uses a custom msgtype outside the Matrix SDK's standard message union.
export interface DirectTransport {
  sendEvent(
    id: string,
    type: string,
    content: Record<string, unknown>,
    txn?: string
  ): Promise<{ event_id: string }>
}
export function sendDirect(
  client: DirectTransport,
  room: string,
  payload: { body: string; block: number; version: number },
  txn?: string,
  extra?: Record<string, unknown>,
  edit = false
) {
  const content = {
    msgtype: 'm.encrypted',
    body: payload.body,
    block: payload.block,
    version: payload.version,
  }
  return client.sendEvent(
    room,
    'm.room.message',
    { ...extra, ...(edit ? { 'm.new_content': content } : {}), ...content },
    txn
  )
}

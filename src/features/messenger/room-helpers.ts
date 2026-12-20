/**
 * Helpers для маппинга Matrix room → Bastyon-address и поиска DM-комнат.
 *
 * Вынесены из messenger-store.ts, чтобы:
 * - переиспользовать `findExistingRoomByAddress` из chat actions HostContext'а;
 * - тестировать без зависимости от Pinia.
 */

import { directInviteTime, resolveDirectInviteTimes } from './lib/direct-invites'
import type { Room, RoomMember } from 'matrix-js-sdk'

import { matrixService } from './services/matrix-service'
import {
  departedDirectPeer,
  resolveMatrixHost,
  getMatrixId,
  isTetatetchat,
  tetatetid,
} from './helpers'

/**
 * Находит «партнёра» в DM-комнате: первого участника, отличного от текущего пользователя.
 * Если по join'ам не нашли — пробует currentState.getMembers (включая invited).
 * Fallback: возвращает roomId, чтобы вызывающий мог отличить «нет партнёра» от ошибки.
 */
export const getPartnerMatrixId = (room: Room | null | undefined): string | null => {
  if (!room) return null
  const myUserId = matrixService.getClient()?.getUserId()
  let otherMember: RoomMember | undefined = room
    .getJoinedMembers?.()
    .find((m: RoomMember) => m.userId !== myUserId)
  if (!otherMember && room.currentState?.getMembers) {
    const allMembers = room.currentState.getMembers()
    otherMember = allMembers.find(
      (m: RoomMember) =>
        m.userId !== myUserId && (m.membership === 'join' || m.membership === 'invite')
    )
  }
  return otherMember ? otherMember.userId : room.roomId || null
}

/**
 * Ищет существующую DM-комнату с указанным Bastyon-адресом.
 * Возвращает roomId или null, если такой комнаты нет.
 */
export const findExistingRoomByAddress = async (
  address: string,
  includeDeparted = false
): Promise<string | null> => {
  const client = matrixService.getClient()
  const invites = new Map<string, string>()
  const room = selectDirectRoom(address, includeDeparted, invites)
  if (!room || !invites.has(room) || invites.size < 2 || client?.getSyncState?.() !== 'SYNCING')
    return room
  // Первый sync уже завершился, но список еще может ждать время приглашений.
  await resolveDirectInviteTimes(client, invites)
  if (client !== matrixService.getClient()) return null
  return selectDirectRoom(address, includeDeparted)
}

function selectDirectRoom(
  address: string,
  includeDeparted: boolean,
  invites?: Map<string, string>
): string | null {
  const hex = matrixService.addressToHex(address).toLowerCase()
  const host = resolveMatrixHost()
  const partnerId = `@${hex}:${host}`
  const myUserId = matrixService.getClient()?.getUserId() || ''
  const tid = myUserId ? tetatetid(getMatrixId(myUserId), hex) : null
  const rooms = matrixService.getRooms()

  // У приглашения синк может принести только наше членство и отправителя.
  // Сначала продолжаем активную переписку, затем предлагаем входящую.
  let invite: string | null = null
  let newest = -1
  let history: string | null = null
  for (const room of rooms) {
    const membership = room.getMyMembership?.()
    if (membership === 'invite') {
      const event = room.getMember?.(myUserId)?.events?.member
      const alias = room.getCanonicalAlias?.()?.split(':')[0]
      const direct =
        event?.getContent?.()?.is_direct === true ||
        (tid && (room.name === `#${tid}` || alias === `#${tid}`))
      if (!direct || event?.getSender?.() !== partnerId) continue
      invites?.set(room.roomId, partnerId)
      const time = directInviteTime(event)
      if (time > newest || (time === newest && room.roomId > (invite ?? ''))) {
        invite = room.roomId
        newest = time
      }
      continue
    }
    if (membership !== 'join' || !isTetatetchat(room)) continue
    if (includeDeparted && departedDirectPeer(room, myUserId) === partnerId) history = room.roomId
    if (getPartnerMatrixId(room) === partnerId && room.getInvitedAndJoinedMemberCount?.() === 2)
      return room.roomId
  }
  return invite ?? history
}

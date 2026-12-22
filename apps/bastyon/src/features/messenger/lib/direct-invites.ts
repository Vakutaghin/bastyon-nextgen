import { Method, type MatrixClient, type MatrixEvent } from 'matrix-js-sdk'
import type { Dialog } from '../types'
import { getMatrixId, tetatetid } from '../helpers'

/** Собеседника определяет полный Matrix ID. У групп отправитель может совпадать. */
export function olderDirectInvites(dialogs: Dialog[]): Map<string, Dialog> {
  const newest = new Map<string, Dialog>()
  const older = new Map<string, Dialog>()
  for (const dialog of dialogs) {
    const sender = dialog.invite?.by
    if (
      !sender?.startsWith('@') ||
      dialog.group ||
      dialog.lastMessage ||
      dialog.partner.id !== sender
    )
      continue
    const prev = newest.get(sender)
    const diff = (dialog.createdAt ?? 0) - (prev?.createdAt ?? 0)
    if (prev && (diff < 0 || (diff === 0 && prev.id >= dialog.id))) continue
    newest.set(sender, dialog)
  }
  for (const dialog of dialogs) {
    const sender = dialog.invite?.by
    const winner = sender && newest.get(sender)
    if (
      winner &&
      winner.id !== dialog.id &&
      !dialog.group &&
      !dialog.lastMessage &&
      dialog.partner.id === sender
    )
      older.set(dialog.id, winner)
  }
  return older
}

/** Проверяем живое событие перед выходом. Снимок списка сам по себе не даёт основания отклонять приглашение. */
function pendingInvite(client: MatrixClient, roomId: string, sender: string) {
  const me = client.getUserId()
  const room = client.getRoom(roomId)
  if (!me || room?.getMyMembership() !== 'invite' || room.getInvitedAndJoinedMemberCount() > 2)
    return
  const event = room.getMember(me)?.events.member
  if (!event || event.getSender() !== sender || event.getContent().membership !== 'invite') return
  const tid = tetatetid(getMatrixId(me), getMatrixId(sender))
  if (
    !event.getContent().is_direct &&
    !(tid && (room.name === '#' + tid || room.getCanonicalAlias()?.split(':')[0] === '#' + tid))
  )
    return
  return event
}

const serverTimes = new WeakMap<MatrixEvent, number>()

export function directInviteTime(event?: MatrixEvent | null): number {
  return event ? event.getTs?.() || serverTimes.get(event) || 0 : 0
}

interface InviteSnapshot {
  rooms?: Array<{
    room_id: string
    membership: string
    invite?: { state_key?: string; sender?: string; origin_server_ts?: number }
  }>
}
const pendingTimes = new WeakMap<MatrixClient, Promise<InviteSnapshot | undefined>>()
const retryAfter = new WeakMap<MatrixClient, number>()

/** В stripped state нет origin_server_ts. У Synapse полное событие приглашения
 * доступно в initialSync. Запрашиваем его только при спорном порядке дублей. */
export async function resolveDirectInviteTimes(
  client: MatrixClient,
  candidates: Map<string, string>
): Promise<void> {
  const required = new Map<string, MatrixEvent>()
  for (const [id, sender] of candidates) {
    const event = pendingInvite(client, id, sender)
    if (event && !directInviteTime(event)) required.set(id, event)
  }
  if (!required.size || Date.now() < (retryAfter.get(client) ?? 0)) return

  // Список и переход из профиля могут ждать один ответ для разных комнат.
  let request = pendingTimes.get(client)
  if (!request) {
    request = client.http
      .authedRequest<InviteSnapshot>(Method.Get, '/initialSync', { limit: '0' }, undefined, {
        localTimeoutMs: 8000,
      })
      .catch(() => undefined)
      .finally(() => pendingTimes.delete(client))
    pendingTimes.set(client, request)
  }
  const data = await request
  for (const room of data?.rooms ?? []) {
    const invite = room.invite
    const event = required.get(room.room_id)
    if (
      !event ||
      room.membership !== 'invite' ||
      !invite?.sender ||
      invite.state_key !== client.getUserId() ||
      !invite.origin_server_ts
    )
      continue
    if (pendingInvite(client, room.room_id, invite.sender) === event)
      serverTimes.set(event, invite.origin_server_ts)
  }
  if ([...required.values()].some((event) => !directInviteTime(event)))
    retryAfter.set(client, Date.now() + 60_000)
}

export async function resolveInviteTimes(client: MatrixClient, dialogs: Dialog[]): Promise<void> {
  const candidates = new Map<string, string>()
  for (const [old, latest] of olderDirectInvites(dialogs)) {
    const sender = latest.invite!.by
    candidates.set(old, sender)
    candidates.set(latest.id, sender)
  }
  await resolveDirectInviteTimes(client, candidates)
  for (const dialog of dialogs) {
    if (!dialog.invite || dialog.group) continue
    const event = client.getRoom(dialog.id)?.getMember(client.getUserId()!)?.events.member
    const ts = directInviteTime(event)
    if (ts) dialog.createdAt = ts
  }
}

const leaving = new WeakMap<MatrixClient, Set<string>>()

export async function declineOlderDirectInvite(
  client: MatrixClient,
  roomId: string,
  latest: Dialog
): Promise<void> {
  const sender = latest.invite?.by
  if (!sender || !client.getRoom) return
  const older = pendingInvite(client, roomId, sender)
  const newer = pendingInvite(client, latest.id, sender)
  if (!older || !newer) return
  // Некоторые серверы отдают stripped state без времени. Там порядок неизвестен.
  const oldTime = directInviteTime(older)
  const newTime = directInviteTime(newer)
  if (!oldTime || !newTime) return
  const diff = newTime - oldTime
  if (diff < 0 || (diff === 0 && latest.id <= roomId)) return
  const active = leaving.get(client) ?? new Set<string>()
  if (active.has(roomId)) return
  leaving.set(client, active)
  active.add(roomId)
  try {
    await client.leave(roomId)
  } finally {
    active.delete(roomId)
  }
}

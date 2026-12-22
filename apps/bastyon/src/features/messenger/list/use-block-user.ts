/**
 * Блокировка собеседника на уровне Matrix (ignore — `m.ignored_user_list`).
 * Чисто фронтовый account-data API (`getIgnoredUsers`/`setIgnoredUsers`), без
 * on-chain/транзакций. Это messenger-level mute (скрывает сообщения), отдельно
 * от on-chain blacklist в социальном графе.
 *
 * NB: непроверяемо без живого Matrix — логика по стандартному matrix-js-sdk.
 */

import { onMounted, ref, watch, type Ref } from 'vue'
import { setUserIgnored } from '@/features/messenger/services/matrix-service/ignored-users'
import { matrixService } from '@/features/messenger/services/matrix-service'

export function useBlockUser(activeRoomId: Ref<string | null>) {
  const isBlocked = ref(false)
  const busy = ref(false)

  function partnerId(): string | null {
    const client = matrixService.getClient()
    const rid = activeRoomId.value
    if (!client || !rid) return null
    try {
      const room = client.getRoom?.(rid)
      const myId = client.getUserId?.()
      if (!room || !myId) return null
      // В группе «собеседника» нет: первым нашёлся бы случайный участник.
      if ((room.getInvitedAndJoinedMemberCount?.() ?? 0) > 2) return null
      // Сначала joined, затем invited: у свежего DM собеседник ещё лишь приглашён
      // (не joined), и поиск только по joined возвращал null — кнопка молча не
      // срабатывала. Тот же случай, что и в mapRoomToDialog.
      let partner = room
        .getJoinedMembers?.()
        ?.find((m: { userId?: string }) => m.userId && m.userId !== myId)
      if (!partner) {
        partner = room.currentState
          ?.getMembers?.()
          ?.find(
            (m: { userId?: string; membership?: string }) =>
              m.userId &&
              m.userId !== myId &&
              (m.membership === 'join' || m.membership === 'invite')
          )
      }
      return partner?.userId ?? null
    } catch {
      return null
    }
  }

  function refresh(): void {
    const client = matrixService.getClient()
    const pid = partnerId()
    const ignored: string[] = client?.getIgnoredUsers?.() ?? []
    isBlocked.value = !!pid && ignored.includes(pid)
  }

  async function setChatBlocked(blocked: boolean): Promise<boolean> {
    const client = matrixService.getClient()
    const pid = partnerId()
    if (!client?.setIgnoredUsers || !pid || busy.value) return false
    busy.value = true
    try {
      await setUserIgnored(client, pid, blocked)
      if (partnerId() === pid) isBlocked.value = blocked
      return true
    } catch {
      refresh()
      return false
    } finally {
      busy.value = false
    }
  }

  watch(activeRoomId, refresh)
  onMounted(refresh)

  return { isBlocked, busy, setChatBlocked, partnerId, refresh }
}

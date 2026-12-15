/**
 * Typing-индикатор для активной комнаты. Слушает на клиенте (matrix-service не
 * имеет `off`, поэтому подписываемся/отписываемся через raw-client):
 * - `m.typing` из синка (событие клиента `event`) — тогда флаги участников
 *   открытой комнаты уже обновлены. Основной путь: `RoomMember.typing` SDK
 *   пробрасывает на клиент не для всех участников, и «печатает…» у
 *   собеседника не появлялось вовсе;
 * - `RoomMember.typing` — там, где он всё же приходит.
 *
 * Логика обновления множества «печатающих» вынесена в чистую {@link applyTypingEvent}
 * — тестируется без Matrix.
 */

import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { matrixService } from '@/features/messenger/services/matrix-service'
import { useMessengerProfileCache } from '@/features/messenger/store/messenger-profile-cache'
import { chatUserName } from '@/features/messenger/helpers'

export interface TypingMember {
  userId: string
  roomId: string
  typing: boolean
}

export interface TypingContext {
  /** Активная комната (для которой показываем индикатор). */
  roomId: string | null
  /** Мой userId — себя не показываем. */
  myId: string | null
}

/**
 * Обновляет множество печатающих userId для активной комнаты.
 * Возвращает НОВОЕ множество (или прежнее, если событие нерелевантно).
 */
export function applyTypingEvent(
  current: ReadonlySet<string>,
  member: TypingMember,
  ctx: TypingContext
): Set<string> {
  if (!ctx.roomId || member.roomId !== ctx.roomId) return new Set(current)
  if (member.userId && member.userId === ctx.myId) return new Set(current)
  const next = new Set(current)
  if (member.typing) next.add(member.userId)
  else next.delete(member.userId)
  return next
}

/**
 * Кто печатает в комнате — по флагам участников. У `m.typing` из синка нет
 * `room_id`, но SDK обновляет флаги до того, как разошлёт событие, поэтому
 * на любое `m.typing` пересчитываем открытую комнату целиком. Себя не показываем.
 */
export function typingFromMembers(
  members: ReadonlyArray<{ userId?: string; typing?: boolean }>,
  myId: string | null
): Set<string> {
  return new Set(
    members
      .filter((m) => m.typing && typeof m.userId === 'string' && m.userId !== myId)
      .map((m) => m.userId as string)
  )
}

const TYPING_EVENT = 'RoomMember.typing'
const CLIENT_EVENT = 'event'

export function useTypingIndicator(activeRoomId: Ref<string | null>) {
  const typingIds = ref<Set<string>>(new Set())
  const profileCache = useMessengerProfileCache()

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- RoomMember из matrix-js-sdk потребляется duck-typing'ом, как и в сторах
  function onTyping(_event: unknown, member: any): void {
    if (!member) return
    const myId = matrixService.getClient()?.getUserId?.() ?? null
    typingIds.value = applyTypingEvent(
      typingIds.value,
      { userId: member.userId, roomId: member.roomId, typing: !!member.typing },
      { roomId: activeRoomId.value, myId }
    )
  }

  function onEvent(event: { getType?: () => string }): void {
    if (event?.getType?.() !== 'm.typing') return
    const rid = activeRoomId.value
    const client = matrixService.getClient()
    const room = rid ? client?.getRoom?.(rid) : null
    if (!room) return
    typingIds.value = typingFromMembers(
      room.getJoinedMembers?.() ?? [],
      client?.getUserId?.() ?? null
    )
  }

  /** Имя первого печатающего (для текста индикатора), либо null. */
  const typingName = computed<string | null>(() => {
    const first = [...typingIds.value][0]
    if (!first) return null
    const client = matrixService.getClient()
    const rid = activeRoomId.value
    const member = rid ? client?.getRoom?.(rid)?.getMember?.(first) : null
    // Имя участника в Matrix у наших пользователей — hex адреса: берём логин.
    return chatUserName(first, profileCache.userProfiles, member?.name || member?.rawDisplayName)
  })

  const isTyping = computed<boolean>(() => typingIds.value.size > 0)

  // Смена комнаты — сбрасываем индикатор.
  watch(activeRoomId, () => {
    typingIds.value = new Set()
  })

  onMounted(() => {
    const client = matrixService.getClient()
    client?.on?.(TYPING_EVENT, onTyping)
    client?.on?.(CLIENT_EVENT, onEvent)
  })
  onBeforeUnmount(() => {
    const client = matrixService.getClient()
    client?.off?.(TYPING_EVENT, onTyping)
    client?.off?.(CLIENT_EVENT, onEvent)
  })

  return { isTyping, typingName }
}

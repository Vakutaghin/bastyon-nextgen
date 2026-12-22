import { prepareGroup, requireGroup, trio, type Trio } from '@nextgen/messenger/group'
import type { HostContext } from '../host-context'
import {
  addressOf,
  directPeer,
  matrixId,
  prepareDirect,
  requireDirect,
} from '@nextgen/messenger/direct'

export type ChatMethods = Pick<
  HostContext,
  'chatOpenRoom' | 'chatGetOrCreateRoom' | 'chatSendMessage'
>

// Both the embedded visit and the iframe action supply a live permission check.
export function createChatMethods(visit?: () => void): ChatMethods {
  // Keep the intended recipient across SDK calls, even during a room state change.
  const prepared = new WeakMap<object, Map<string, string>>()
  const groups = new WeakMap<object, Map<string, Trio>>()
  return {
    async chatOpenRoom(roomid, guard = visit) {
      guard?.()
      const { useMessengerStore } = await import('@/features/messenger/store/messenger-store')
      const messenger = useMessengerStore()
      guard?.()
      await messenger.openMessenger()
      guard?.()
      await messenger.openChat(roomid)
    },
    async chatGetOrCreateRoom(users, parameters, guard = visit) {
      if (!Array.isArray(users) || !users[0]) throw new Error('chat_no_users')
      const params = parameters as { context?: unknown; reinvite?: boolean } | undefined
      if (users.length !== 1 && !(visit && users.length === 2 && params?.context))
        throw new Error('chat_group_rooms_not_supported')
      const address = users[0]
      guard?.()
      const [
        { matrixService },
        { useMessengerStore },
        { findExistingRoomByAddress },
        { parseProfileKeys },
      ] = await Promise.all([
        import('@/features/messenger/services/matrix-service'),
        import('@/features/messenger/store/messenger-store'),
        import('@/features/messenger/room-helpers'),
        import('@/features/messenger/helpers'),
      ])
      guard?.()
      const store = useMessengerStore()
      await store.initMatrix()
      guard?.()
      const client = await store.ensureLiveClient()
      if (!client) throw new Error('chat_not_ready')
      const check = () => {
        guard?.()
        if (client !== matrixService.getClient()) throw new Error('chat_not_ready')
      }
      check()
      await store.fetchProfiles(users)
      check()
      for (const address of users) {
        const keys = store.userProfiles[address]?.k
        if (parseProfileKeys(typeof keys === 'string' ? keys : '').length < 12)
          throw new Error('recipient_keys_missing')
      }
      if (users.length === 2) {
        const expected = trio(client, users, params?.context)
        const roomid = await prepareGroup(client, expected, check, params?.reinvite === true)
        const rooms = groups.get(client) ?? new Map<string, Trio>()
        rooms.set(roomid, expected)
        groups.set(client, rooms)
        return { roomid }
      }
      const peer = matrixId(address, client.getDomain())
      const roomid = await prepareDirect(
        client,
        peer,
        check,
        () => findExistingRoomByAddress(address, true),
        (parameters as { reinvite?: boolean } | undefined)?.reinvite === true
      )
      const selected = prepared.get(client) ?? new Map<string, string>()
      selected.set(roomid, peer)
      prepared.set(client, selected)
      return { roomid }
    },
    async chatSendMessage(roomid, content, guard = visit) {
      if (!roomid || typeof roomid !== 'string') throw new Error('chat_no_roomid')
      const text =
        typeof content === 'string' ? content : (content as { body?: unknown } | null)?.body
      if (typeof text !== 'string' || !text.trim()) throw new Error('chat_empty_content')
      guard?.()
      const [{ useMessengerStore }, { useMessengerChatStore }, { matrixService }] =
        await Promise.all([
          import('@/features/messenger/store/messenger-store'),
          import('@/features/messenger/store/messenger-chat-store'),
          import('@/features/messenger/services/matrix-service'),
        ])
      guard?.()
      const store = useMessengerStore()
      await store.initMatrix()
      guard?.()
      const client = await store.ensureLiveClient()
      guard?.()
      if (!client) throw new Error('chat_not_ready')
      const group = groups.get(client)?.get(roomid)
      if (group) {
        const check = () => {
          guard?.()
          if (client !== matrixService.getClient()) throw new Error('chat_not_ready')
          requireGroup(client, roomid, group)
        }
        check()
        const result = await useMessengerChatStore().sendTextContent(
          roomid,
          text,
          undefined,
          undefined,
          { group: { ids: group.ids, check }, requireEncryption: true }
        )
        if (!result?.event_id) throw new Error('chat_no_receipt')
        return { event_id: result.event_id }
      }
      const info = directPeer(client.getRoom(roomid), client.getUserId())
      const intended = prepared.get(client)?.get(roomid)
      if (intended && intended !== info?.peer) throw new Error('chat_not_ready')
      const partner = info && addressOf(info.peer, client.getDomain())
      if (!info || !partner || info.state !== 'active') throw new Error('chat_not_ready')
      const checkDirect = () => {
        guard?.()
        if (client !== matrixService.getClient()) throw new Error('chat_not_ready')
        requireDirect(client, roomid, info.peer)
      }
      checkDirect()
      const result = await useMessengerChatStore().sendTextContent(
        roomid,
        text,
        undefined,
        undefined,
        { directPartner: partner, checkDirect, requireEncryption: true }
      )
      if (!result?.event_id) throw new Error('chat_no_receipt')
      return { event_id: result.event_id }
    },
  }
}

import { getAddressFromMatrixId, getEventId, getEventSender, isMessageEvent } from '../../helpers'
import { findMentions } from '../../lib/mentions'
import type { Dialog } from '../../types'
import type { MxEvent } from '../messenger-chat-store/types'
import type { MessengerStoreContext } from './types'

/** Проверяем только уже загруженную часть ленты. Сначала самое новое:
 * его квитанция закрывает и все более ранние упоминания. */
export async function findUnreadMention(
  dialog: Dialog,
  events: MxEvent[],
  me: string,
  isRead: ((id: string) => boolean) | undefined,
  mapMessage: MessengerStoreContext['chatStore']['mapEventToMessage'],
  canceled: () => boolean
): Promise<string | undefined> {
  const address = getAddressFromMatrixId(me)
  if (!address) return
  let remaining = dialog.unreadCount
  for (let i = events.length - 1; i >= 0; i--) {
    if (canceled()) return
    const event = events[i]!
    const id = getEventId(event)
    if (!id.startsWith('$')) continue
    if (isRead?.(id)) return
    if (!isMessageEvent(event) || getEventSender(event) === me) continue
    if (!isRead && remaining-- <= 0) return
    // Как у превью, с расшифровкой и учетом правок и удалений.
    const message =
      id === dialog.lastMessage?.id
        ? dialog.lastMessage
        : await mapMessage(event, false).catch(() => null)
    if (
      message &&
      !message.deleted &&
      message.senderId !== me &&
      findMentions(message.text).some((match) => match.address === address)
    )
      return id
  }
}

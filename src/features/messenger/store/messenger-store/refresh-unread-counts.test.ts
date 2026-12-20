import { describe, it, expect, vi } from 'vitest'
import { mentionToken } from '../../lib/mentions'
import { useDialogMapping } from './use-dialog-mapping'

const rooms = vi.hoisted(() => new Map<string, unknown>())
vi.mock('../../services/matrix-service', () => ({
  matrixService: {
    hexToAddress: () => 'P' + '1'.repeat(33),
    getClient: () => ({ getUserId: () => '@0a0b0c:host' }),
    getRoom: (roomId: string) => rooms.get(roomId) ?? null,
  },
}))
const PEER_ID = '@abcdef:host'

describe('useDialogMapping — refreshUnreadCounts', () => {
  it('счётчики — по свежим числам сервера; открытый чат — ноль, чужие id не трогаются', () => {
    const counts: Record<string, number> = {
      '!a:host': 0,
      '!b:host': 5,
      '!open:host': 2,
      '!invite:host': 0,
    }
    rooms.clear()
    for (const id of Object.keys(counts)) {
      rooms.set(id, {
        roomId: id,
        getUnreadNotificationCount: () => counts[id],
        getMyMembership: () => (id === '!invite:host' ? 'invite' : 'join'),
      })
    }
    const dialogs = [
      { id: '!a:host', unreadCount: 3 },
      { id: '!b:host', unreadCount: 1 },
      { id: '!open:host', unreadCount: 4 },
      { id: 'channel:PAuthor', unreadCount: 7 },
      // Приглашение сервер не считает — остаётся одним новым.
      { id: '!invite:host', unreadCount: 1 },
    ]
    const uiStore = { isChatOnScreen: (id: string) => id === '!open:host', dialogs }
    const { refreshUnreadCounts } = useDialogMapping({
      uiStore,
      chatStore: {},
      profileCache: {},
    } as never)

    refreshUnreadCounts()

    expect(dialogs.map((d) => d.unreadCount)).toEqual([0, 5, 0, 7, 1])
  })

  /** Комната с числом сервера 4 и отметкой прочтения на `readTo`. */
  const unreadRoom = (readTo: string, over: Record<string, unknown> = {}) => ({
    roomId: '!a:host',
    getUnreadNotificationCount: () => 4,
    getMyMembership: () => 'join',
    getLiveTimeline: () => ({
      getEvents: () => [{ getId: () => '$1' }, { getId: () => '$2' }, { getId: () => '~local' }],
    }),
    hasUserReadEvent: (_me: string, id: string) => id === readTo,
    ...over,
  })
  const refresh = (dialog: Record<string, unknown>, room: unknown) => {
    rooms.clear()
    rooms.set('!a:host', room)
    useDialogMapping({
      uiStore: { isChatOnScreen: () => false, dialogs: [dialog] },
      chatStore: {},
      profileCache: {},
    } as never).refreshUnreadCounts()
    return dialog
  }

  it.each([true, false])(
    'обращение раньше последнего сообщения, без звука %s, затем квитанция с другого устройства',
    async (muted) => {
      let read = ''
      const group = { memberCount: 3, previewIds: [] }
      const dialog = {
        id: '!a:host',
        group,
        unreadCount: muted ? 0 : 2,
        hasUnread: muted,
        muted,
        lastMessage: {
          id: '$2',
          text: mentionToken('P' + '2'.repeat(33), 'me'),
          senderId: PEER_ID,
        },
      }
      const mapEventToMessage = vi.fn(async () => ({
        text: mentionToken('P' + '1'.repeat(33), 'newName'),
        senderId: PEER_ID,
      }))
      const event = (id: string, sender = PEER_ID) => ({
        event_id: id,
        type: 'm.room.message',
        sender,
      })
      rooms.set(
        dialog.id,
        unreadRoom('', {
          getUnreadNotificationCount: () => (muted ? 0 : 2),
          hasUserReadEvent: (_me: string, id: string) => read === id,
          getLiveTimeline: () => ({
            getEvents: () => [event('$1'), event('$own', '@0a0b0c:host'), event('$2')],
          }),
        })
      )
      const { refreshUnreadCounts } = useDialogMapping({
        uiStore: { isChatOnScreen: () => false, dialogs: [dialog] },
        chatStore: { mapEventToMessage },
      } as never)
      refreshUnreadCounts()
      await vi.waitFor(() => expect(dialog).toHaveProperty('unreadMentionId', '$1'))
      read = '$1'
      refreshUnreadCounts()
      expect(dialog).not.toHaveProperty('unreadMentionId')
      expect(mapEventToMessage).toHaveBeenCalledTimes(1)
      if (muted) {
        read = '$2'
        refreshUnreadCounts()
        expect(dialog).not.toHaveProperty('hasUnread')
      }
    }
  )

  it('открытие группы до завершения расшифровки не возвращает значок', async () => {
    const dialog = { id: '!a:host', group: { memberCount: 3, previewIds: [] }, unreadCount: 2 }
    const uiStore = {
      dialogs: [dialog],
      activeChatId: '',
      isChatOnScreen: (id: string): boolean => id === uiStore.activeChatId,
    }
    let resolve!: (text: string) => void
    const decrypted = new Promise<string>((done) => {
      resolve = done
    })
    const mapEventToMessage = vi.fn(async () => ({ text: await decrypted, senderId: PEER_ID }))
    rooms.set(
      dialog.id,
      unreadRoom('', {
        getLiveTimeline: () => ({
          getEvents: () => [{ event_id: '$1', type: 'm.room.encrypted', sender: PEER_ID }],
        }),
      })
    )
    const { refreshUnreadCounts } = useDialogMapping({
      uiStore,
      chatStore: { mapEventToMessage },
    } as never)
    refreshUnreadCounts()
    expect(mapEventToMessage).toHaveBeenCalledTimes(1)
    uiStore.activeChatId = dialog.id
    refreshUnreadCounts()
    resolve(mentionToken('P' + '1'.repeat(33), 'name'))
    await new Promise((done) => setTimeout(done, 0))
    expect(dialog.unreadCount).toBe(0)
    expect(dialog).not.toHaveProperty('unreadMentionId')
  })

  it('выбранный в свернутом окне чат остается непрочитанным до возвращения', () => {
    const row = { id: '!a:host', unreadCount: 0 }
    let visible = false
    const uiStore = { dialogs: [row], activeChatId: row.id, isChatOnScreen: () => visible }
    rooms.set(row.id, unreadRoom('$1'))
    const { refreshUnreadCounts } = useDialogMapping({ uiStore } as never)
    refreshUnreadCounts()
    expect(row.unreadCount).toBe(4)
    visible = true
    refreshUnreadCounts()
    expect(row.unreadCount).toBe(0)
  })

  it('тихий личный чат уходит из непрочитанных после прочтения с другого устройства', () => {
    const row = {
      id: '!a:host',
      muted: true,
      hasUnread: true,
      unreadCount: 0,
      lastMessage: { id: '$2' },
    }
    const room = unreadRoom('$2', { getUnreadNotificationCount: () => 0 })
    expect(refresh(row, room)).not.toHaveProperty('hasUnread')
  })

  it('чат дочитан, а число сервера ещё прежнее — ноль; новое после отметки — число сервера', () => {
    const row = () => ({ id: '!a:host', unreadCount: 4 })
    expect(refresh(row(), unreadRoom('$2')).unreadCount).toBe(0)
    expect(refresh(row(), unreadRoom('$1')).unreadCount).toBe(4)
  })

  it('приглашение приняли — строка больше не приглашение, «1» ушла', () => {
    const row = { id: '!a:host', unreadCount: 1, invite: { by: PEER_ID } }
    const joined = unreadRoom('', { getUnreadNotificationCount: () => 0 })
    expect(refresh(row, joined)).toEqual({ id: '!a:host', unreadCount: 0 })
  })

  it('приглашение, которое открыли и не приняли, — по-прежнему одно новое', () => {
    const row = { id: '!a:host', unreadCount: 0, invite: { by: PEER_ID } }
    const invited = unreadRoom('$2', { getMyMembership: () => 'invite' })
    expect(refresh({ ...row }, invited)).toMatchObject({ unreadCount: 4, invite: { by: PEER_ID } })
  })
})

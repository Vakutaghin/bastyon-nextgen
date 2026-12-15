import { describe, it, expect, vi } from 'vitest'
import { useDialogMapping } from './use-dialog-mapping'

const rooms = vi.hoisted(() => new Map<string, unknown>())
vi.mock('../../services/matrix-service', () => ({
  matrixService: {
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
    const uiStore = { activeChatId: '!open:host', dialogs }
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
      uiStore: { activeChatId: null, dialogs: [dialog] },
      chatStore: {},
      profileCache: {},
    } as never).refreshUnreadCounts()
    return dialog
  }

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

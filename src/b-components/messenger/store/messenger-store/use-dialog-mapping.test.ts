import { describe, it, expect, vi, beforeEach } from 'vitest'

const muted = vi.hoisted(() => new Set<string>())
const rooms = vi.hoisted(() => new Map<string, unknown>())

vi.mock('@/i18n', () => ({
  t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k),
}))
vi.mock('../../services/matrix-service', () => ({
  matrixService: {
    getClient: () => ({ getUserId: () => '@0a0b0c:host', getProfileInfo: undefined }),
    getBaseUrl: () => 'https://mx.host',
    hexToAddress: (hex: string) => `P${hex.toUpperCase()}ADDRESS0000`,
    isRoomMuted: (roomId: string) => muted.has(roomId),
    getRoom: (roomId: string) => rooms.get(roomId) ?? null,
  },
}))

import { useDialogMapping } from './use-dialog-mapping'
import { tetatetid } from '../../helpers'

const PEER_HEX = 'abcdef'
const PEER_ID = `@${PEER_HEX}:host`
const PEER_ADDR = `P${PEER_HEX.toUpperCase()}ADDRESS0000`

// Событие в форме, которую понимают getEvent*-хелперы (сырой JSON + геттеры).
function mxEvent(type: string, ts: number, id = `$${ts}`) {
  return {
    event_id: id,
    room_id: '!room:host',
    sender: PEER_ID,
    origin_server_ts: ts,
    type,
    content: { msgtype: 'm.text', body: 'hi' },
    getId: () => id,
    getType: () => type,
    getTs: () => ts,
    getContent: () => ({ msgtype: 'm.text', body: 'hi' }),
  }
}

function fakeRoom(over: Record<string, unknown> = {}) {
  const peer = { userId: PEER_ID, name: PEER_HEX, membership: 'join' }
  const me = { userId: '@0a0b0c:host', name: 'me', membership: 'join' }
  return {
    roomId: '!room:host',
    name: '',
    getJoinedMembers: () => [me, peer],
    getInvitedAndJoinedMemberCount: () => 2,
    currentState: { getMembers: () => [me, peer] },
    getMember: (id: string) => (id === PEER_ID ? peer : null),
    getLiveTimeline: () => ({
      getEvents: () => [
        mxEvent('m.room.message', 100),
        mxEvent('m.reaction', 300),
        mxEvent('m.room.message', 200),
      ],
    }),
    getUnreadNotificationCount: () => 3,
    ...over,
  }
}

function ctx(
  over: {
    activeChatId?: string | null
    profiles?: Record<string, unknown>
    /** Состав группы, по которому решается шифрование (как при отправке). */
    memberIds?: string[]
  } = {}
) {
  const chatStore = {
    pcryptoService: {},
    getOrderedMemberIds: vi.fn(() => over.memberIds ?? ['@0a0b0c:host', PEER_ID, '@c0c0:host']),
    ensurePcryptoInitialized: vi.fn(),
    waitForPcrypto: vi.fn(),
    getMatrixAvatarUrl: (u: string) => `mx:${u}`,
    mapEditPreview: vi.fn(async () => ({
      id: '$orig',
      chatId: '!room:host',
      senderId: PEER_ID,
      text: 'исправленное',
      timestamp: 400,
      read: true,
      status: 'sent' as const,
    })),
    mapEventToMessage: vi.fn(async (e: { event_id: string; origin_server_ts: number }) => ({
      id: e.event_id,
      chatId: '!room:host',
      senderId: PEER_ID,
      text: 'hi',
      timestamp: e.origin_server_ts,
      read: true,
      status: 'sent' as const,
    })),
  }
  const profileCache = { userProfiles: over.profiles ?? {}, fetchProfiles: vi.fn() }
  const uiStore = { activeChatId: over.activeChatId ?? null, isInitInProgress: false }
  return { ctx: { uiStore, chatStore, profileCache } as never, chatStore, profileCache }
}

describe('useDialogMapping — mapRoomToDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    muted.clear()
  })

  it('DM с профилем в кэше: имя/аватар/verified из профиля, последнее сообщение и unread из комнаты', async () => {
    const { ctx: c } = ctx({
      profiles: {
        [PEER_ADDR]: { name: 'alice', i: 'https://img.host/a.jpg', badges: ['verified'] },
      },
    })
    const { mapRoomToDialog } = useDialogMapping(c)
    const d = await mapRoomToDialog(fakeRoom())
    expect(d.id).toBe('!room:host')
    expect(d.partner).toEqual({
      id: PEER_ID,
      name: 'alice',
      avatar: 'https://img.host/a.jpg',
      verified: true,
      mark: 'verified',
    })
    expect(d.unreadCount).toBe(3)
    // m.reaction (ts 300) не считается сообщением — берётся последнее m.room.message
    expect(d.lastMessage?.id).toBe('$200')
    expect(d.createdAt).toBe(100)
  })

  it('DM без профиля: имя = hex-локалпарт заменяется на Bastyon-адрес, профиль дозапрашивается', async () => {
    const { ctx: c, profileCache } = ctx()
    const { mapRoomToDialog } = useDialogMapping(c)
    const d = await mapRoomToDialog(fakeRoom())
    expect(d.partner.name).toBe(PEER_ADDR)
    expect(profileCache.fetchProfiles).toHaveBeenCalledWith([PEER_ADDR])
  })

  it('модератор и «акула» — значок из бейджей узла, модератор старше', async () => {
    const { ctx: c } = ctx({
      profiles: { [PEER_ADDR]: { name: 'alice', badges: ['shark', 'moderator'] } },
    })
    const d = await useDialogMapping(c).mapRoomToDialog(fakeRoom())
    expect(d.partner.verified).toBe(false)
    expect(d.partner.mark).toBe('moderator')
  })

  it('verified через flags.real, если бейджей нет', async () => {
    const { ctx: c } = ctx({
      profiles: { [PEER_ADDR]: { name: 'bob', badges: [], flags: { real: '1' } } },
    })
    const { mapRoomToDialog } = useDialogMapping(c)
    const d = await mapRoomToDialog(fakeRoom())
    expect(d.partner.verified).toBe(true)
  })

  it('активный чат → unreadCount = 0', async () => {
    const { ctx: c } = ctx({ activeChatId: '!room:host' })
    const { mapRoomToDialog } = useDialogMapping(c)
    const d = await mapRoomToDialog(fakeRoom())
    expect(d.unreadCount).toBe(0)
  })

  describe('группа', () => {
    const me = { userId: '@0a0b0c:host', name: 'me', membership: 'join', powerLevel: 100 }
    const peer = { userId: PEER_ID, name: PEER_HEX, membership: 'join' }
    const carol = { userId: '@c0c0:host', name: 'Carol', membership: 'invite' }
    const left = { userId: '@dead:host', name: 'dead', membership: 'leave' }

    function groupRoom(state: Record<string, Record<string, unknown>>, over = {}) {
      const members = [me, peer, carol, left]
      return fakeRoom({
        name: '@Team',
        getJoinedMembers: () => [me, peer],
        getInvitedAndJoinedMemberCount: () => 3,
        currentState: {
          getMembers: () => members,
          getStateEvents: (type: string) =>
            state[type] ? { getContent: () => state[type] } : null,
        },
        getMember: (id: string) => members.find((m) => m.userId === id) ?? null,
        getAvatarUrl: () => 'https://mx.host/peer-avatar',
        ...over,
      })
    }

    it('название без «@», картинка комнаты, а не аватар участника', async () => {
      const { ctx: c } = ctx()
      const d = await useDialogMapping(c).mapRoomToDialog(
        groupRoom({
          'm.room.name': { name: '@Team' },
          'm.room.avatar': { avatarUrl: 'data:image/png;base64,AAAA' },
          'm.room.topic': { topic: 'Обо_всём_подряд' },
        })
      )
      expect(d.partner).toEqual({
        id: '!room:host',
        name: 'Team',
        avatar: 'data:image/png;base64,AAAA',
        verified: false,
        mark: null,
      })
      expect(d.group).toEqual({
        memberCount: 3,
        previewIds: [PEER_ID, '@c0c0:host'],
        topic: 'Обо всём подряд',
      })
    })

    it('без картинки — без аватара (рисуется мозаика), профили мозаики дозапрашиваются', async () => {
      const { ctx: c, profileCache } = ctx()
      const d = await useDialogMapping(c).mapRoomToDialog(
        groupRoom({ 'm.room.name': { name: '@Team' } })
      )
      expect(d.partner.avatar).toBeUndefined()
      expect(profileCache.fetchProfiles).toHaveBeenCalledWith([PEER_ADDR, 'PC0C0ADDRESS0000'])
    })

    it('без названия — имена участников из профилей', async () => {
      const { ctx: c } = ctx({ profiles: { [PEER_ADDR]: { name: 'alice' } } })
      const d = await useDialogMapping(c).mapRoomToDialog(
        groupRoom({}, { name: 'abcdef and 1 other' })
      )
      expect(d.partner.name).toBe('alice, Carol')
    })

    it('на двоих, но с «@» — группа, а не личный чат', async () => {
      const { ctx: c } = ctx()
      const d = await useDialogMapping(c).mapRoomToDialog(
        groupRoom({ 'm.room.name': { name: '@Duo' } }, { getInvitedAndJoinedMemberCount: () => 2 })
      )
      expect(d.group?.memberCount).toBe(3)
      expect(d.partner.name).toBe('Duo')
    })

    it('открытая группа', async () => {
      const { ctx: c } = ctx()
      const d = await useDialogMapping(c).mapRoomToDialog(
        groupRoom({ 'm.room.name': { name: '@Team' } }, { getJoinRule: () => 'public' })
      )
      expect(d.group?.isPublic).toBe(true)
      // Открытую группу прежний клиент не шифрует — шапка об этом предупредит.
      expect(d.group?.unencrypted).toBe('public')
    })

    it('от 50 участников — без шифрования, как отправка; до 50 — шифруется', async () => {
      const ids = (n: number) => Array.from({ length: n }, (_, i) => `@${i.toString(16)}:host`)
      const big = ctx({ memberIds: ids(50) })
      const room = groupRoom({ 'm.room.name': { name: '@Team' } })
      const d = await useDialogMapping(big.ctx).mapRoomToDialog(room)
      expect(d.group?.unencrypted).toBe('large')
      expect(big.chatStore.getOrderedMemberIds).toHaveBeenCalledWith(room, expect.any(Number))

      const small = ctx({ memberIds: ids(49) })
      const e = await useDialogMapping(small.ctx).mapRoomToDialog(
        groupRoom({ 'm.room.name': { name: '@Team' } })
      )
      expect(e.group).not.toHaveProperty('unencrypted')
    })
  })

  describe('без звука', () => {
    it('правило уведомлений комнаты → muted; новое чужое сообщение без отметки прочтения → hasUnread', async () => {
      muted.add('!room:host')
      const { ctx: c } = ctx()
      const d = await useDialogMapping(c).mapRoomToDialog(
        fakeRoom({ hasUserReadEvent: () => false, getUnreadNotificationCount: () => 0 })
      )
      expect(d.muted).toBe(true)
      expect(d.hasUnread).toBe(true)
    })

    it('прочитано или чат открыт — без отметки нового', async () => {
      muted.add('!room:host')
      const read = await useDialogMapping(ctx().ctx).mapRoomToDialog(
        fakeRoom({ hasUserReadEvent: () => true })
      )
      expect(read.hasUnread).toBeUndefined()
      const open = await useDialogMapping(ctx({ activeChatId: '!room:host' }).ctx).mapRoomToDialog(
        fakeRoom({ hasUserReadEvent: () => false })
      )
      expect(open.hasUnread).toBeUndefined()
    })

    it('со звуком полей нет', async () => {
      const d = await useDialogMapping(ctx().ctx).mapRoomToDialog(fakeRoom())
      expect(d.muted).toBeUndefined()
      expect(d.hasUnread).toBeUndefined()
    })
  })

  describe('закрепление', () => {
    it('метка m.favourite → pinned с её порядком', async () => {
      const d = await useDialogMapping(ctx().ctx).mapRoomToDialog(
        fakeRoom({ tags: { 'm.favourite': { order: 0.25 } } })
      )
      expect(d.pinned).toBe(0.25)
    })

    it('без метки и у приглашения — не закреплён', async () => {
      const plain = await useDialogMapping(ctx().ctx).mapRoomToDialog(fakeRoom({ tags: {} }))
      expect(plain.pinned).toBeUndefined()
      const invite = await useDialogMapping(ctx().ctx).mapRoomToDialog(
        fakeRoom({ tags: { 'm.favourite': { order: 0.5 } }, getMyMembership: () => 'invite' })
      )
      expect(invite.pinned).toBeUndefined()
    })
  })

  describe('личная комната «#<sha224>»', () => {
    const TETATET_NAME = `#${tetatetid('0a0b0c', PEER_HEX)}`
    const me = { userId: '@0a0b0c:host', name: 'me', membership: 'join' }

    it('собеседник вышел: чат остаётся личным, вместо имени комнаты — адрес, профиль дозапрашивается', async () => {
      const peer = { userId: PEER_ID, name: PEER_HEX, membership: 'leave' }
      const { ctx: c, profileCache } = ctx()
      const { mapRoomToDialog } = useDialogMapping(c)
      const d = await mapRoomToDialog(
        fakeRoom({
          name: TETATET_NAME,
          getJoinedMembers: () => [me],
          getInvitedAndJoinedMemberCount: () => 1,
          currentState: { getMembers: () => [me, peer] },
          getMember: (id: string) => (id === PEER_ID ? peer : null),
        })
      )
      expect(d.peerLeft).toBe(true)
      expect(d.partner.id).toBe(PEER_ID)
      expect(d.partner.name).toBe(PEER_ADDR)
      expect(profileCache.fetchProfiles).toHaveBeenCalledWith([PEER_ADDR])
    })

    it('профиль пришёл — ник собеседника', async () => {
      const peer = { userId: PEER_ID, membership: 'leave' }
      const { ctx: c } = ctx({ profiles: { [PEER_ADDR]: { name: 'alice' } } })
      const { mapRoomToDialog } = useDialogMapping(c)
      const d = await mapRoomToDialog(
        fakeRoom({
          name: TETATET_NAME,
          getJoinedMembers: () => [me],
          getInvitedAndJoinedMemberCount: () => 1,
          currentState: { getMembers: () => [me, peer] },
          getMember: () => null,
        })
      )
      expect(d.partner.name).toBe('alice')
    })

    it('собеседника ещё нет в участниках — «Чат», а не хэш', async () => {
      const { ctx: c } = ctx()
      const { mapRoomToDialog } = useDialogMapping(c)
      const d = await mapRoomToDialog(
        fakeRoom({
          name: TETATET_NAME,
          getJoinedMembers: () => [me],
          getInvitedAndJoinedMemberCount: () => 1,
          currentState: { getMembers: () => [me] },
          getMember: () => null,
        })
      )
      expect(d.partner.name).toBe('appMsg.messenger.chat')
    })
  })

  it('пустой таймлайн → без lastMessage и createdAt', async () => {
    const { ctx: c } = ctx()
    const { mapRoomToDialog } = useDialogMapping(c)
    const d = await mapRoomToDialog(fakeRoom({ getLiveTimeline: () => ({ getEvents: () => [] }) }))
    expect(d.lastMessage).toBeUndefined()
    expect(d.createdAt).toBeUndefined()
  })

  describe('приглашение: чат создал собеседник, мы ещё не вступили', () => {
    const me = { userId: '@0a0b0c:host', events: { member: mxEvent('m.room.member', 5000) } }
    const invitedRoom = (over: Record<string, unknown> = {}) =>
      fakeRoom({
        getMyMembership: () => 'invite',
        getLiveTimeline: () => ({ getEvents: () => [] }),
        getMember: (id: string) => (id === me.userId ? me : null),
        getUnreadNotificationCount: () => 0,
        ...over,
      })

    it('время — когда пригласили, а не 0 (чат не уходит в низ списка)', async () => {
      const { ctx: c } = ctx()
      const d = await useDialogMapping(c).mapRoomToDialog(invitedRoom())
      expect(d.lastMessage).toBeUndefined()
      expect(d.createdAt).toBe(5000)
    })

    it('приглашение — новое сообщение: непрочитанных 1 (сервер его не считает), не точка', async () => {
      const { ctx: c } = ctx()
      const d = await useDialogMapping(c).mapRoomToDialog(invitedRoom())
      expect(d.unreadCount).toBe(1)
      expect(d.hasUnread).toBeUndefined()
      // Сервер что-то насчитал — его число.
      const counted = await useDialogMapping(c).mapRoomToDialog(
        invitedRoom({ getUnreadNotificationCount: () => 3 })
      )
      expect(counted.unreadCount).toBe(3)
    })

    it('чат открыт — без отметки нового', async () => {
      const { ctx: c } = ctx({ activeChatId: '!room:host' })
      const d = await useDialogMapping(c).mapRoomToDialog(invitedRoom())
      expect(d.unreadCount).toBe(0)
      expect(d.hasUnread).toBeUndefined()
    })

    it('кто пригласил — в списке «Приглашение в чат» вместо пустой строки', async () => {
      const { ctx: c } = ctx()
      const invite = { ...mxEvent('m.room.member', 5000), getSender: () => PEER_ID }
      const d = await useDialogMapping(c).mapRoomToDialog(
        invitedRoom({
          getMember: (id: string) =>
            id === me.userId ? { ...me, events: { member: invite } } : null,
        })
      )
      expect(d.invite).toEqual({ by: PEER_ID })
    })

    it('вступили — приглашения в диалоге нет', async () => {
      const { ctx: c } = ctx()
      const d = await useDialogMapping(c).mapRoomToDialog(fakeRoom())
      expect(d.invite).toBeUndefined()
    })

    it('события приглашения нет — createdAt не задан', async () => {
      const { ctx: c } = ctx()
      const d = await useDialogMapping(c).mapRoomToDialog(invitedRoom({ getMember: () => null }))
      expect(d.createdAt).toBeUndefined()
    })
  })
})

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

describe('useDialogMapping — правки', () => {
  const edit = {
    ...mxEvent('m.room.message', 400, '$edit'),
    content: { body: 'x', 'm.relates_to': { rel_type: 'm.replace', event_id: '$orig' } },
  }
  const withEvents = (events: unknown[]) =>
    fakeRoom({ getLiveTimeline: () => ({ getEvents: () => events }) })

  it('правка после сообщения — в строке само сообщение, а не правка', async () => {
    const { ctx: c, chatStore } = ctx()
    const d = await useDialogMapping(c).mapRoomToDialog(
      withEvents([mxEvent('m.room.message', 200), edit])
    )
    expect(d.lastMessage?.id).toBe('$200')
    expect(chatStore.mapEditPreview).not.toHaveBeenCalled()
  })

  it('исходного в ленте ещё нет — в строке текст правки', async () => {
    const { ctx: c } = ctx()
    const d = await useDialogMapping(c).mapRoomToDialog(withEvents([edit]))
    expect(d.lastMessage).toMatchObject({ id: '$orig', text: 'исправленное' })
  })
})

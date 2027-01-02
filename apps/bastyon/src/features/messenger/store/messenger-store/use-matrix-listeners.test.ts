import { describe, it, expect, vi, beforeEach } from 'vitest'

type Handler = (...args: unknown[]) => unknown
const handlers: Record<string, Handler> = {}
const client = {
  getUserId: () => '@me:host',
  retryImmediately: vi.fn(),
}
const markRoomRead = vi.fn(async (_roomId: string) => {})
const notifyMessage = vi.fn()
const mutedRooms = new Set<string>()
const audioPlay = vi.fn(() => Promise.resolve())

vi.mock('@/i18n', () => ({ t: (k: string) => k }))
vi.mock('@/composables/use-browser-notifications', () => ({
  notifyMessage: (...a: unknown[]) => notifyMessage(...a),
}))
vi.mock('@/services/logger', () => ({ logger: { scope: () => ({ error: vi.fn() }) } }))
vi.mock('@/assets/sounds/glass.mp3', () => ({ default: 'glass.mp3' }))
vi.mock('@/assets/sounds/donate.mp3', () => ({ default: 'coin.mp3' }))
vi.mock('@/assets/sounds/notification.mp3', () => ({
  default: 'drop.mp3',
}))
vi.mock('../../services/matrix-service', () => ({
  matrixService: {
    on: (name: string, h: Handler) => {
      handlers[name] = h
    },
    getClient: () => client,
    isRoomMuted: (roomId: string) => mutedRooms.has(roomId),
  },
}))

import { MENTIONS_TAG } from '../../lib/group-notifications'
import { mentionToken } from '../../lib/mentions'
import { registerMatrixListeners } from './use-matrix-listeners'
import { resetAppSoundsForTests } from '@/services/app-sounds'
import { resetAppForegroundForTests, setAppActiveForTests } from '@/helpers/common/app-foreground'

const ROOM = '!room:host'

function mxEvent(type: string, over: Record<string, unknown> = {}) {
  const content = { msgtype: 'm.text', body: 'hi', ...((over.content as object) || {}) }
  const id = (over.id as string) || '$e1'
  return {
    event_id: id,
    room_id: ROOM,
    sender: (over.sender as string) || '@peer:host',
    origin_server_ts: (over.ts as number) ?? Date.now(),
    type,
    content,
    redacts: over.redacts,
    getId: () => id,
    getType: () => type,
    getRoomId: () => ROOM,
    getSender: () => (over.sender as string) || '@peer:host',
    getTs: () => (over.ts as number) ?? Date.now(),
    getContent: () => content,
  }
}

const room = { roomId: ROOM, getMember: (id: string) => ({ name: `name-of-${id}` }) }

function setup(
  activeChatId: string | null,
  options: {
    onScreen?: boolean
    silences?: (roomId: string, senderId: string) => Promise<boolean>
  } = {}
) {
  // Виджет по умолчанию открыт и на экране — read-marker шлём только тогда (V30).
  const onScreen = options.onScreen ?? true
  const chatStore = {
    messages: {} as Record<string, { id: string }[]>,
    currentUser: { id: 'me', name: 'me' },
    mapEventToMessage: vi.fn(async (e: { event_id: string }) => ({ id: e.event_id, text: 'hi' })),
    enrichMessagesWithReactions: vi.fn(),
    adoptLocalEcho: vi.fn(async () => {}),
    applyEdit: vi.fn(async () => {}),
    noteReceipt: vi.fn(),
    loadMessages: vi.fn(async () => {}),
    watchUndecrypted: vi.fn(),
    retryUndecrypted: vi.fn(),
  }
  const uiStore = {
    dialogs: [],
    activeChatId,
    syncState: 'STOPPED',
    syncError: null as string | null,
    syncErrorDetail: null as string | null,
    setSyncError(text: () => string) {
      this.syncError = text()
    },
    dialogsLoadedOnce: false,
    isChatOnScreen: (chatId: string | null) => onScreen && !!chatId && chatId === activeChatId,
  }
  const loadDialogs = vi.fn(async () => {})
  const scheduleLoadDialogs = vi.fn()
  const onTokenRejected = vi.fn()
  const refreshUnreadCounts = vi.fn()
  const flushReadMarkers = vi.fn()
  const noteRoom = vi.fn()
  registerMatrixListeners({ uiStore, chatStore, profileCache: {} } as never, {
    loadDialogs,
    scheduleLoadDialogs,
    markRoomRead,
    onTokenRejected,
    refreshUnreadCounts,
    flushReadMarkers,
    silences: options.silences,
    archive: {
      noteRoom,
      remove: vi.fn(),
      removeAuthored: vi.fn(),
      scheduleWalk: vi.fn(),
      scheduleAll: vi.fn(),
      kick: vi.fn(),
    },
  })
  return {
    chatStore,
    uiStore,
    loadDialogs,
    scheduleLoadDialogs,
    onTokenRejected,
    refreshUnreadCounts,
    flushReadMarkers,
    noteRoom,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  resetAppSoundsForTests()
  vi.stubGlobal(
    'Audio',
    class {
      play = audioPlay
    }
  )
})

describe('registerMatrixListeners — Room.timeline', () => {
  it('позднее событие старой сессии не возвращает очищенную комнату и не помечает ее прочитанной', async () => {
    const { chatStore, uiStore } = setup(ROOM)
    let finish!: (message: { id: string; text: string }) => void
    chatStore.mapEventToMessage.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      })
    )
    const pending = handlers['Room.timeline']!(mxEvent('m.room.message'), room, false)
    await vi.waitFor(() => expect(chatStore.mapEventToMessage).toHaveBeenCalled())
    chatStore.currentUser.id = '@other:host'
    uiStore.activeChatId = null
    delete chatStore.messages[ROOM]
    finish({ id: '$demo', text: 'test' })
    await pending
    expect(chatStore.messages[ROOM]).toBeUndefined()
    expect(markRoomRead).not.toHaveBeenCalled()
  })

  it('регистрирует оба обработчика', () => {
    setup(null)
    expect(typeof handlers['Room.timeline']).toBe('function')
    expect(typeof handlers['sync']).toBe('function')
  })

  it('события из начала таймлайна (пагинация) игнорируются', async () => {
    const { chatStore, scheduleLoadDialogs } = setup(ROOM)
    await handlers['Room.timeline']!(mxEvent('m.room.message'), room, true)
    expect(chatStore.mapEventToMessage).not.toHaveBeenCalled()
    expect(scheduleLoadDialogs).not.toHaveBeenCalled()
  })

  it('m.reaction в активном чате обогащает список реакциями, в неактивном — нет', async () => {
    const { chatStore } = setup(ROOM)
    chatStore.messages[ROOM] = [{ id: '$m1' }]
    await handlers['Room.timeline']!(mxEvent('m.reaction'), room, false)
    expect(chatStore.enrichMessagesWithReactions).toHaveBeenCalledWith(
      room,
      chatStore.messages[ROOM],
      '@me:host'
    )

    const other = setup('!other:host')
    other.chatStore.messages[ROOM] = [{ id: '$m1' }]
    await handlers['Room.timeline']!(mxEvent('m.reaction'), room, false)
    expect(other.chatStore.enrichMessagesWithReactions).not.toHaveBeenCalled()
  })

  it('m.room.redaction: на месте сообщения — отметка, кто и когда удалил', async () => {
    const { chatStore, scheduleLoadDialogs } = setup(ROOM)
    chatStore.messages[ROOM] = [
      { id: '$keep', text: 'остаётся' },
      { id: '$gone', text: 'секрет', senderId: '@peer:host' },
    ] as never
    await handlers['Room.timeline']!(
      mxEvent('m.room.redaction', { redacts: '$gone', sender: '@peer:host', ts: 1_000 }),
      room,
      false
    )
    expect(chatStore.messages[ROOM]![0]).toEqual({ id: '$keep', text: 'остаётся' })
    expect(chatStore.messages[ROOM]![1]).toMatchObject({
      id: '$gone',
      text: '',
      deleted: { by: '@peer:host', at: 1_000 },
    })
    expect(scheduleLoadDialogs).not.toHaveBeenCalled()
  })

  it('после удаления упоминания сбрасывает отметку и проверяет предыдущие', async () => {
    const { uiStore, scheduleLoadDialogs } = setup(null)
    const dialog = { id: ROOM, unreadMentionId: '$gone' }
    uiStore.dialogs.push(dialog as never)
    await handlers['Room.timeline']!(mxEvent('m.room.redaction', { redacts: '$gone' }), room, false)
    expect(dialog).not.toHaveProperty('unreadMentionId')
    expect(scheduleLoadDialogs).toHaveBeenCalledTimes(1)
  })

  it('новое сообщение в активном чате: добавляется один раз, ставится read-marker, диалоги перезагружаются', async () => {
    const { chatStore, scheduleLoadDialogs } = setup(ROOM)
    const ev = mxEvent('m.room.message', { id: '$new' })
    await handlers['Room.timeline']!(ev, room, false)
    await handlers['Room.timeline']!(ev, room, false)
    expect(chatStore.messages[ROOM]).toEqual([{ id: '$new', text: 'hi' }])
    expect(chatStore.currentUser.id).toBe('@me:host') // 'me' → реальный id из клиента
    expect(markRoomRead).toHaveBeenCalledWith(ROOM)
    expect(chatStore.enrichMessagesWithReactions).toHaveBeenCalled()
    expect(scheduleLoadDialogs).toHaveBeenCalledTimes(2)
    // своё сообщение из активного чата звук не играет
    expect(audioPlay).not.toHaveBeenCalled()
  })

  it('свежее чужое сообщение в неактивном чате: звук + уведомление, в ленту не пишется', async () => {
    const { chatStore, scheduleLoadDialogs } = setup('!other:host')
    await handlers['Room.timeline']!(
      mxEvent('m.room.message', { sender: '@peer:host' }),
      room,
      false
    )
    expect(audioPlay).toHaveBeenCalledTimes(1)
    expect(notifyMessage).toHaveBeenCalledWith('name-of-@peer:host', 'hi')
    expect(chatStore.messages[ROOM]).toBeUndefined()
    expect(scheduleLoadDialogs).toHaveBeenCalledTimes(1)
  })

  it.each(['mine', 'other', 'plain', 'failed', 'muted', 'hidden'])(
    'только упоминания после расшифровки - %s',
    async (kind) => {
      const { chatStore } = setup(null, { silences: async () => kind === 'hidden' })
      const address = 'P' + '1'.repeat(33)
      chatStore.currentUser.id = '@' + address + ':host'
      const text =
        kind === 'plain'
          ? '@name'
          : mentionToken(kind === 'other' ? 'P' + '2'.repeat(33) : address, 'name')
      if (kind === 'muted') mutedRooms.add(ROOM)
      if (kind === 'failed')
        chatStore.mapEventToMessage.mockRejectedValueOnce(new Error('missing key'))
      else chatStore.mapEventToMessage.mockResolvedValueOnce({ id: '$e1', text })
      try {
        await handlers['Room.timeline']!(
          mxEvent('m.room.message'),
          { ...room, tags: { [MENTIONS_TAG]: {} } },
          false
        )
        await new Promise((resolve) => setTimeout(resolve, 0))
        expect(notifyMessage).toHaveBeenCalledTimes(kind === 'mine' ? 1 : 0)
        expect(audioPlay).toHaveBeenCalledTimes(kind === 'mine' ? 1 : 0)
      } finally {
        mutedRooms.delete(ROOM)
      }
    }
  )

  const edit = () =>
    mxEvent('m.room.message', {
      content: {
        body: '* hi',
        'm.new_content': { msgtype: 'm.text', body: 'hi' },
        'm.relates_to': { rel_type: 'm.replace', event_id: '$orig' },
      },
    })

  it('правка сообщения — не новое сообщение: без звука и уведомления', async () => {
    const { noteRoom, scheduleLoadDialogs } = setup('!other:host')
    await handlers['Room.timeline']!(edit(), room, false)
    expect(audioPlay).not.toHaveBeenCalled()
    expect(notifyMessage).not.toHaveBeenCalled()
    expect(scheduleLoadDialogs).toHaveBeenCalledTimes(1)
    // В копии на устройстве исходное перепишется с новым текстом.
    expect(noteRoom).toHaveBeenCalledWith(ROOM, '$orig')
  })

  it('правка в открытом чате — новой строки нет, отметка прочтения уходит', async () => {
    markRoomRead.mockClear()
    const { chatStore } = setup(ROOM)
    chatStore.messages[ROOM] = [{ id: '$orig' }]
    await handlers['Room.timeline']!(edit(), room, false)
    expect(chatStore.messages[ROOM]).toEqual([{ id: '$orig' }])
    expect(chatStore.mapEventToMessage).not.toHaveBeenCalled()
    expect(markRoomRead).toHaveBeenCalledWith(ROOM)
  })

  it('Event.replaced: сообщение меняется в ленте, в списке и в копии', () => {
    const { chatStore, noteRoom, scheduleLoadDialogs } = setup(ROOM)
    const original = mxEvent('m.room.message', { id: '$orig' })
    handlers['Event.replaced']!(original)
    expect(chatStore.applyEdit).toHaveBeenCalledWith(original)
    expect(noteRoom).toHaveBeenCalledWith(ROOM, '$orig')
    expect(scheduleLoadDialogs).toHaveBeenCalledTimes(1)
  })

  it('пачка сообщений подряд — один звук, уведомление на каждое', async () => {
    setup('!other:host')
    for (const id of ['$a', '$b', '$c']) {
      await handlers['Room.timeline']!(mxEvent('m.room.message', { id }), room, false)
    }
    expect(audioPlay).toHaveBeenCalledTimes(1)
    expect(notifyMessage).toHaveBeenCalledTimes(3)
  })

  it('«Без звука» — ни звука, ни уведомления, но список обновляется', async () => {
    const { scheduleLoadDialogs } = setup('!other:host')
    mutedRooms.add(ROOM)
    try {
      await handlers['Room.timeline']!(mxEvent('m.room.message'), room, false)
    } finally {
      mutedRooms.clear()
    }
    expect(audioPlay).not.toHaveBeenCalled()
    expect(notifyMessage).not.toHaveBeenCalled()
    expect(scheduleLoadDialogs).toHaveBeenCalledTimes(1)
  })

  it('чат спрятан фильтром входящих — ни звука, ни уведомления, но список обновляется', async () => {
    let release!: (quiet: boolean) => void
    const silences = vi.fn(() => new Promise<boolean>((r) => (release = r)))
    const { scheduleLoadDialogs } = setup('!other:host', { silences })
    // Фильтр ждёт профиль отправителя — обработка сообщения его не ждёт.
    await handlers['Room.timeline']!(mxEvent('m.room.message'), room, false)
    expect(silences).toHaveBeenCalledWith(ROOM, '@peer:host')
    expect(scheduleLoadDialogs).toHaveBeenCalledTimes(1)
    release(true)
    await new Promise((r) => setTimeout(r, 0))
    expect(audioPlay).not.toHaveBeenCalled()
    expect(notifyMessage).not.toHaveBeenCalled()
  })

  it('фильтр пропустил — звук и уведомление, как обычно', async () => {
    setup('!other:host', { silences: async () => false })
    await handlers['Room.timeline']!(mxEvent('m.room.message'), room, false)
    await new Promise((r) => setTimeout(r, 0))
    expect(audioPlay).toHaveBeenCalledTimes(1)
    expect(notifyMessage).toHaveBeenCalledTimes(1)
  })

  it('старое сообщение (старше SOUND_MAX_AGE) не озвучивается', async () => {
    setup('!other:host')
    await handlers['Room.timeline']!(
      mxEvent('m.room.message', { ts: Date.now() - 10 * 60_000 }),
      room,
      false
    )
    expect(audioPlay).not.toHaveBeenCalled()
    expect(notifyMessage).not.toHaveBeenCalled()
  })
})

describe('registerMatrixListeners — sync', () => {
  it('ERROR → текст ошибки; PREPARED → ошибка снята, диалоги загружены, dialogsLoadedOnce', async () => {
    const { uiStore, loadDialogs } = setup(null)
    handlers['sync']!('ERROR')
    expect(uiStore.syncState).toBe('ERROR')
    expect(uiStore.syncError).toBe('appMsg.messenger.syncError')

    handlers['sync']!('PREPARED')
    expect(uiStore.syncError).toBeNull()
    expect(loadDialogs).toHaveBeenCalledWith(true)
    await Promise.resolve()
    await Promise.resolve()
    expect(uiStore.dialogsLoadedOnce).toBe(true)
  })

  it('каждый ответ синка пересчитывает непрочитанные: прочитали на другом устройстве', () => {
    const { refreshUnreadCounts, flushReadMarkers } = setup(null)
    handlers['sync']!('PREPARED', null)
    expect(refreshUnreadCounts).not.toHaveBeenCalled()
    expect(flushReadMarkers).not.toHaveBeenCalled()
    handlers['sync']!('SYNCING', 'PREPARED')
    handlers['sync']!('SYNCING', 'SYNCING')
    expect(refreshUnreadCounts).toHaveBeenCalledTimes(2)
    // Связь есть — уходят и недошедшие отметки «прочитано».
    expect(flushReadMarkers).toHaveBeenCalledTimes(2)
    handlers['sync']!('ERROR', 'SYNCING')
    expect(refreshUnreadCounts).toHaveBeenCalledTimes(2)
    expect(flushReadMarkers).toHaveBeenCalledTimes(2)
  })

  it('обрыв сразу после возврата в приложение — переподключение без паузы SDK', () => {
    resetAppForegroundForTests()
    client.retryImmediately.mockClear()
    setup(null)
    // Не уходило в фон — обрыв как обрыв, пауза SDK остаётся.
    handlers['sync']!('RECONNECTING', 'SYNCING')
    expect(client.retryImmediately).not.toHaveBeenCalled()

    const now = Date.now()
    setAppActiveForTests(false, now - 60_000)
    setAppActiveForTests(true, now - 1_000)
    handlers['sync']!('RECONNECTING', 'SYNCING')
    expect(client.retryImmediately).toHaveBeenCalledTimes(1)

    // Давно вернулись — снова с паузой.
    setAppActiveForTests(false, now - 40_000)
    setAppActiveForTests(true, now - 30_000)
    handlers['sync']!('RECONNECTING', 'SYNCING')
    expect(client.retryImmediately).toHaveBeenCalledTimes(1)
    resetAppForegroundForTests()
  })
})

describe('Room.receipt', () => {
  it('новая комната (приглашение), своё членство и название группы — список перезагружается', () => {
    const { scheduleLoadDialogs } = setup(null)
    handlers['Room']!({ roomId: '!invite:host' })
    handlers['Room.myMembership']!({ roomId: ROOM }, 'join', 'invite')
    handlers['Room.name']!({ roomId: ROOM })
    expect(scheduleLoadDialogs).toHaveBeenCalledTimes(3)
  })

  it('приняли приглашение открытого чата — загружается история', async () => {
    const { chatStore } = setup(ROOM)
    markRoomRead.mockClear()
    handlers['Room.myMembership']!({ roomId: ROOM }, 'join', 'invite')
    expect(chatStore.loadMessages).toHaveBeenCalledWith(ROOM)
    await Promise.resolve()
    expect(markRoomRead).toHaveBeenCalledWith(ROOM)
  })

  it('вступление в другой чат или не по приглашению историю не трогает', () => {
    const { chatStore } = setup(ROOM)
    handlers['Room.myMembership']!({ roomId: '!other:host' }, 'join', 'invite')
    handlers['Room.myMembership']!({ roomId: ROOM }, 'join', undefined)
    handlers['Room.myMembership']!({ roomId: ROOM }, 'invite', undefined)
    expect(chatStore.loadMessages).not.toHaveBeenCalled()
  })

  /** Комната приглашения: своё событие членства — от кого и когда. */
  const invitedRoom = (ts: number, by = '@peer:host') => ({
    roomId: '!invite:host',
    getMember: (id: string) =>
      id === '@me:host'
        ? { events: { member: { getSender: () => by, getTs: () => ts } } }
        : { name: `name-of-${id}` },
  })
  const settle = () => new Promise((r) => setTimeout(r, 0))

  it('новое приглашение — как новое сообщение: звук и уведомление от пригласившего', async () => {
    setup(null)
    handlers['Room.myMembership']!(invitedRoom(Date.now()), 'invite', undefined)
    await settle()
    expect(audioPlay).toHaveBeenCalledTimes(1)
    expect(notifyMessage).toHaveBeenCalledWith(
      'name-of-@peer:host',
      'messenger.history.invitePreview'
    )
  })

  it('приглашение без времени уведомляет при новом синке, но не на старте', async () => {
    const { uiStore } = setup(null)
    handlers['Room.myMembership']!(invitedRoom(0), 'invite', undefined)
    await settle()
    expect(notifyMessage).not.toHaveBeenCalled()
    uiStore.syncState = 'SYNCING'
    handlers['Room.myMembership']!(invitedRoom(0), 'invite', undefined)
    await settle()
    expect(notifyMessage).toHaveBeenCalledTimes(1)
  })

  it('давнее приглашение (SDK сообщает о нём на старте), открытый чат, фильтр входящих — тихо', async () => {
    setup(null)
    handlers['Room.myMembership']!(invitedRoom(Date.now() - 61_000), 'invite', undefined)
    setup('!invite:host')
    handlers['Room.myMembership']!(invitedRoom(Date.now()), 'invite', undefined)
    const silences = vi.fn(async () => true)
    setup(null, { silences })
    handlers['Room.myMembership']!(invitedRoom(Date.now()), 'invite', undefined)
    await settle()
    expect(silences).toHaveBeenCalledWith('!invite:host', '@peer:host')
    expect(audioPlay).not.toHaveBeenCalled()
    expect(notifyMessage).not.toHaveBeenCalled()
  })

  it('вступили, вышли или приглашение повторилось — не звенит', async () => {
    setup(null)
    handlers['Room.myMembership']!(invitedRoom(Date.now()), 'join', 'invite')
    handlers['Room.myMembership']!(invitedRoom(Date.now()), 'leave', 'invite')
    handlers['Room.myMembership']!(invitedRoom(Date.now()), 'invite', 'invite')
    await settle()
    expect(audioPlay).not.toHaveBeenCalled()
  })

  it('квитанция о прочтении пересчитывает галочки своей комнаты и непрочитанные', () => {
    const { chatStore, refreshUnreadCounts } = setup(ROOM)
    handlers['Room.receipt']!({}, room)
    expect(chatStore.noteReceipt).toHaveBeenCalledWith(ROOM)
    expect(refreshUnreadCounts).toHaveBeenCalledTimes(1)
  })

  it('приняли приглашение — непрочитанные пересчитываются сразу, не дожидаясь списка', () => {
    const { refreshUnreadCounts } = setup(null)
    handlers['Room.myMembership']!({ roomId: ROOM }, 'join', 'invite')
    expect(refreshUnreadCounts).toHaveBeenCalledTimes(1)
  })
})

describe('Room.timeline — свёрнутый виджет (V30)', () => {
  it('не шлёт read-marker, если чат выбран, но окно свёрнуто', async () => {
    const { chatStore } = setup(ROOM, { onScreen: false })
    const ev = mxEvent('m.room.message', { id: '$ev-hidden' })

    await handlers['Room.timeline']!(ev, room, false)

    // Сообщение в ленту всё равно попадает (чат выбран), но «прочитано»
    // собеседнику не уходит — окно свёрнуто.
    expect(chatStore.messages[ROOM]?.map((m) => m.id)).toEqual(['$ev-hidden'])
    expect(markRoomRead).not.toHaveBeenCalled()
  })

  it('свёрнутое окно ведёт себя как неактивный чат: звук и уведомление приходят', async () => {
    setup(ROOM, { onScreen: false })

    await handlers['Room.timeline']!(
      mxEvent('m.room.message', { id: '$ev-hidden-2', sender: '@peer:host' }),
      room,
      false
    )

    expect(audioPlay).toHaveBeenCalledTimes(1)
    expect(notifyMessage).toHaveBeenCalled()
  })
})

describe('sync — баннер ошибки (S38)', () => {
  it('гаснет после восстановления связи, а не только на PREPARED', async () => {
    const { uiStore } = setup(null)

    handlers['sync']!('ERROR')
    expect(uiStore.syncError).toBe('appMsg.messenger.syncError')

    // Повторный PREPARED за жизнь клиента не приходит — связь восстанавливается
    // переходом в SYNCING.
    handlers['sync']!('SYNCING')
    expect(uiStore.syncError).toBeNull()
    expect(uiStore.syncState).toBe('SYNCING')
  })

  it('CATCHUP тоже снимает баннер', () => {
    const { uiStore } = setup(null)
    handlers['sync']!('ERROR')
    handlers['sync']!('CATCHUP')
    expect(uiStore.syncError).toBeNull()
  })

  it('говорит, почему: нет связи — и техническую подпись для поддержки', () => {
    const { uiStore, onTokenRejected } = setup(null)
    const error = Object.assign(new Error('fetch failed: Failed to fetch'), {
      name: 'ConnectionError',
    })
    handlers['sync']!('ERROR', 'RECONNECTING', { error })
    expect(uiStore.syncError).toBe('appMsg.messenger.syncError: appMsg.messenger.syncErrorNetwork')
    expect(uiStore.syncErrorDetail).toContain('sync network | Bastyon ')
    expect(onTokenRejected).not.toHaveBeenCalled()

    handlers['sync']!('SYNCING', 'ERROR')
    expect(uiStore.syncErrorDetail).toBeNull()
  })

  it('сервер отверг токен — новый вход, синк сам уже не вернётся', () => {
    const { uiStore, onTokenRejected } = setup(null)
    handlers['sync']!('ERROR', 'SYNCING', {
      error: { httpStatus: 401, errcode: 'M_UNKNOWN_TOKEN' },
    })
    expect(uiStore.syncErrorDetail).toContain('sync HTTP 401 M_UNKNOWN_TOKEN')
    expect(onTokenRejected).toHaveBeenCalledTimes(1)
  })
})

describe('копия своего события (`~`-id) получает настоящий id', () => {
  it('Room.localEchoUpdated передаёт событие и прежний id в chatStore.adoptLocalEcho', () => {
    const { chatStore, scheduleLoadDialogs } = setup(ROOM)
    const ev = mxEvent('m.room.message', { id: '$real' })
    handlers['Room.localEchoUpdated']!(ev, room, `~${ROOM}:m1.1`, 'sending')
    expect(chatStore.adoptLocalEcho).toHaveBeenCalledWith(ev, `~${ROOM}:m1.1`)
    // Список тоже узнаёт: у последнего сообщения «…» сменится на «✓».
    expect(scheduleLoadDialogs).toHaveBeenCalled()
  })

  it('пока копия расшифровывалась, она ушла на сервер — в ленту ложится настоящий id', async () => {
    const { chatStore } = setup(ROOM)
    let id = `~${ROOM}:m1.1`
    const ev = { ...mxEvent('m.room.message', { sender: '@me:host' }), getId: () => id }
    chatStore.mapEventToMessage.mockImplementationOnce(async () => {
      const msg = { id, text: 'hi' }
      id = '$real'
      return msg
    })
    chatStore.messages[ROOM] = [{ id: '$real' }]
    await handlers['Room.timeline']!(ev, room, false)
    expect(chatStore.messages[ROOM]!.map((m) => m.id)).toEqual(['$real'])
  })
})

describe('повторная расшифровка заглушек', () => {
  it('пришёл ключ группы — повтор в этой комнате и пересчёт превью', async () => {
    const { chatStore, scheduleLoadDialogs } = setup(ROOM)
    await handlers['Room.timeline']!(mxEvent('m.room.encryption'), room, false)
    expect(chatStore.retryUndecrypted).toHaveBeenCalledWith(ROOM)
    expect(scheduleLoadDialogs).toHaveBeenCalled()
    expect(chatStore.mapEventToMessage).not.toHaveBeenCalled()
  })

  it('сменился состав участников — тоже повод', async () => {
    const { chatStore } = setup(null)
    await handlers['Room.timeline']!(mxEvent('m.room.member'), room, false)
    expect(chatStore.retryUndecrypted).toHaveBeenCalledWith(ROOM)
  })

  it('новое сообщение в открытом чате — заглушки в нём под присмотром', async () => {
    const { chatStore } = setup(ROOM)
    await handlers['Room.timeline']!(mxEvent('m.room.message'), room, false)
    expect(chatStore.watchUndecrypted).toHaveBeenCalledWith(ROOM)
  })

  it('связь вернулась после ошибки — повтор во всех чатах', () => {
    const { chatStore, scheduleLoadDialogs } = setup(ROOM)
    handlers['sync']!('SYNCING', 'ERROR')
    expect(chatStore.retryUndecrypted).toHaveBeenCalledWith()
    expect(scheduleLoadDialogs).toHaveBeenCalled()
  })

  it('обычный синк без перерыва повода не даёт', () => {
    const { chatStore } = setup(ROOM)
    handlers['sync']!('SYNCING', 'SYNCING')
    handlers['sync']!('PREPARED', null)
    expect(chatStore.retryUndecrypted).not.toHaveBeenCalled()
  })
})

it('ignores timeline work completed after the user changed', async () => {
  const { chatStore, noteRoom, scheduleLoadDialogs } = setup(ROOM)
  const pending = handlers['Room.timeline']!(mxEvent('m.room.message'), room, false)
  chatStore.currentUser.id = '@other:host'
  await pending
  expect(chatStore.messages[ROOM]).toBeUndefined()
  expect(markRoomRead).not.toHaveBeenCalled()
  expect(noteRoom).not.toHaveBeenCalled()
  expect(scheduleLoadDialogs).not.toHaveBeenCalled()
})

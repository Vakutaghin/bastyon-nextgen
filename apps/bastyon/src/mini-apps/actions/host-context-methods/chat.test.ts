import { prepareDirect } from '@nextgen/messenger/direct'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createChatMethods } from './chat'

// --- mocks for the lazily-imported messenger modules ---
const openMessenger = vi.fn()
const openChat = vi.fn()
const initMatrix = vi.fn(async () => {})
const me = '@414141:matrix.example',
  peer = '@4144445231:matrix.example'
const find = vi.fn<() => Promise<string | null>>()
const create = vi.fn()
const invite = vi.fn()
const sendTextContent = vi.fn()
const users = [
  { userId: me, membership: 'join', getDMInviter: () => peer },
  { userId: peer, membership: 'invite' },
]
const room = {
  getMyMembership: () => users[0]!.membership,
  currentState: { getMembers: () => users },
  getMember: (id: string) => users.find((member) => member.userId === id),
  getInvitedAndJoinedMemberCount: () => users.length,
}
const client = {
  getRoom: () => room,
  getDomain: () => 'matrix.example',
  getUserId: () => me,
  createRoom: create,
  invite,
}
const live = vi.fn()
const profile = { k: '' }
vi.mock('@/features/messenger/room-helpers', () => ({ findExistingRoomByAddress: () => find() }))
vi.mock('@/features/messenger/services/matrix-service', () => ({
  matrixService: { getClient: () => client },
}))
vi.mock('@/features/messenger/helpers', () => ({
  parseProfileKeys: (keys: string) => keys.split(',').filter(Boolean),
}))
vi.mock('@/features/messenger/store/messenger-store', () => ({
  useMessengerStore: () => ({
    openMessenger,
    openChat,
    initMatrix,
    ensureLiveClient: live,
    fetchProfiles: vi.fn(),
    userProfiles: { ADDR1: profile },
  }),
}))
vi.mock('@/features/messenger/store/messenger-chat-store', () => ({
  useMessengerChatStore: () => ({ sendTextContent }),
}))
beforeEach(() => {
  vi.clearAllMocks()
  create.mockResolvedValue({ room_id: '!created' })
  find.mockResolvedValue(null)
  users.length = 2
  users[1]!.membership = 'invite'
  profile.k = Array(12).fill('key').join(',')
  live.mockResolvedValue(client)
  sendTextContent.mockResolvedValue({ event_id: 'e1' })
})

describe('chatOpenRoom', () => {
  it('открывает беседу поверх приложения', async () => {
    const { chatOpenRoom } = createChatMethods()

    await chatOpenRoom('!abc')

    expect(openMessenger).toHaveBeenCalledOnce()
    expect(openChat).toHaveBeenCalledWith('!abc')
  })
})

describe('chatGetOrCreateRoom', () => {
  it('throw chat_no_users при пустом массиве', async () => {
    const { chatGetOrCreateRoom } = createChatMethods()
    await expect(chatGetOrCreateRoom([], undefined)).rejects.toThrow('chat_no_users')
  })

  it('throw chat_no_users если передан не массив', async () => {
    const { chatGetOrCreateRoom } = createChatMethods()
    await expect(chatGetOrCreateRoom(undefined as unknown as string[], undefined)).rejects.toThrow(
      'chat_no_users'
    )
  })

  it('throw chat_group_rooms_not_supported при >1 пользователе', async () => {
    const { chatGetOrCreateRoom } = createChatMethods()
    await expect(chatGetOrCreateRoom(['a', 'b'], undefined)).rejects.toThrow(
      'chat_group_rooms_not_supported'
    )
  })

  it('throw chat_no_users если первый адрес пустой', async () => {
    const { chatGetOrCreateRoom } = createChatMethods()
    await expect(chatGetOrCreateRoom([''], undefined)).rejects.toThrow('chat_no_users')
  })

  it('возвращает существующую комнату не создавая новую', async () => {
    find.mockResolvedValue('!existing')
    const chat = createChatMethods()
    expect(await chat.chatGetOrCreateRoom(['ADDR1'])).toEqual({ roomid: '!existing' })
    expect(create).not.toHaveBeenCalled()
  })
  it('ждет синхронизации, создает одну личную комнату при двух вызовах', async () => {
    const prepare = () =>
      prepareDirect(client as unknown as Parameters<typeof prepareDirect>[0], peer, vi.fn(), find)
    expect(await Promise.all([prepare(), prepare()])).toEqual(['!created', '!created'])
    expect(create).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ invite: [peer], is_direct: true })
    )
  })
  it('не создает комнату без синхронизации или ключей', async () => {
    live.mockResolvedValueOnce(null)
    const chat = createChatMethods()
    await expect(chat.chatGetOrCreateRoom(['ADDR1'])).rejects.toThrow('chat_not_ready')
    profile.k = ''
    await expect(chat.chatGetOrCreateRoom(['ADDR1'])).rejects.toThrow('recipient_keys_missing')
    expect(create).not.toHaveBeenCalled()
  })
  it('вышедшего приглашает в ту же комнату только после подтверждения', async () => {
    const chat = createChatMethods()
    find.mockResolvedValue('!old')
    users[1]!.membership = 'leave'
    await expect(chat.chatGetOrCreateRoom(['ADDR1'])).rejects.toThrow('chat_reinvite')
    expect(invite).not.toHaveBeenCalled()
    invite.mockImplementationOnce(() => {
      users[1]!.membership = 'invite'
    })
    expect(await chat.chatGetOrCreateRoom(['ADDR1'], { reinvite: true })).toEqual({
      roomid: '!old',
    })
    expect(invite).toHaveBeenCalledWith('!old', peer)
    expect(create).not.toHaveBeenCalled()
  })
  it('не открывает и не отправляет в группу с продавцом', async () => {
    users.push({ userId: '@other:matrix.example', membership: 'join' })
    find.mockResolvedValue('!group')
    const chat = createChatMethods()
    await expect(chat.chatGetOrCreateRoom(['ADDR1'])).rejects.toThrow('chat_not_ready')
    await expect(chat.chatSendMessage('!group', 'offer')).rejects.toThrow('chat_not_ready')
    expect(sendTextContent).not.toHaveBeenCalled()
  })
  it('проверяет отзыв доступа и состав комнаты во время шифрования', async () => {
    let allowed = true
    const chat = createChatMethods(() => {
      if (!allowed) throw new Error('denied')
    })
    sendTextContent.mockImplementationOnce(async (_id, _body, _extra, _txn, opts) => {
      allowed = false
      opts.checkDirect()
    })
    await expect(chat.chatSendMessage('!dm', 'offer')).rejects.toThrow('denied')
    allowed = true
    sendTextContent.mockImplementationOnce(async (_id, _body, _extra, _txn, opts) => {
      users[1]!.membership = 'leave'
      opts.checkDirect()
    })
    await expect(chat.chatSendMessage('!dm', 'offer')).rejects.toThrow('chat_not_ready')
  })
})

describe('chatSendMessage', () => {
  it('throw chat_no_roomid если roomid пустой', async () => {
    const { chatSendMessage } = createChatMethods()
    await expect(chatSendMessage('', 'hi')).rejects.toThrow('chat_no_roomid')
  })

  it('throw chat_no_roomid если roomid не строка', async () => {
    const { chatSendMessage } = createChatMethods()
    await expect(chatSendMessage(123 as unknown as string, 'hi')).rejects.toThrow('chat_no_roomid')
  })

  it('отправляет строковый content (через зашифрованный sendTextContent)', async () => {
    sendTextContent.mockResolvedValue({ event_id: 'e9' })
    const { chatSendMessage } = createChatMethods()

    const res = await chatSendMessage('!r', 'hello')

    expect(initMatrix).toHaveBeenCalledTimes(1)
    expect(sendTextContent).toHaveBeenCalledWith(
      '!r',
      'hello',
      undefined,
      undefined,
      expect.objectContaining({ directPartner: 'ADDR1', requireEncryption: true })
    )
    expect(res).toEqual({ event_id: 'e9' })
  })

  it('извлекает body из объектного content', async () => {
    const { chatSendMessage } = createChatMethods()

    await chatSendMessage('!r', { body: 'from-body' } as unknown as string)

    expect(sendTextContent).toHaveBeenCalledWith(
      '!r',
      'from-body',
      undefined,
      undefined,
      expect.objectContaining({ directPartner: 'ADDR1', requireEncryption: true })
    )
  })

  it('throw chat_empty_content при пустой строке', async () => {
    const { chatSendMessage } = createChatMethods()
    await expect(chatSendMessage('!r', '')).rejects.toThrow('chat_empty_content')
  })

  it('throw chat_empty_content при объекте без body', async () => {
    const { chatSendMessage } = createChatMethods()
    await expect(chatSendMessage('!r', { foo: 'bar' } as unknown as string)).rejects.toThrow(
      'chat_empty_content'
    )
  })

  it('не сообщает об успехе без подтверждения Matrix', async () => {
    sendTextContent.mockResolvedValue(null)
    await expect(createChatMethods().chatSendMessage('!r', 'hi')).rejects.toThrow('chat_no_receipt')
  })
})

it('refuses a swapped recipient between preparing and sending', async () => {
  const chat = createChatMethods()
  find.mockResolvedValue('!prepared')
  await chat.chatGetOrCreateRoom(['ADDR1'])
  const previous = users[1]!.userId
  try {
    users[1]!.userId = '@616263:matrix.example'
    users[0]!.getDMInviter = () => users[1]!.userId
    await expect(chat.chatSendMessage('!prepared', 'hello')).rejects.toThrow('chat_not_ready')
    expect(sendTextContent).not.toHaveBeenCalled()
  } finally {
    users[1]!.userId = previous
    users[0]!.getDMInviter = () => peer
  }
})

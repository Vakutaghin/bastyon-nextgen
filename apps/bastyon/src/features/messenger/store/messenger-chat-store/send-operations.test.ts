import { describe, it, expect, vi, afterEach } from 'vitest'
import type { Message } from '../../types'
import { matrix, isTetatetchat, ROOM, setup, encryptKey, toastError } from './sending-fixture'
it('ошибка реакции снимает только свою отметку, двойное нажатие не дублирует запрос', async () => {
  const { api, messages } = setup()
  const message = { id: '$m', reactions: [{ key: 'ok', count: 2, my: false }] } as Message
  messages[ROOM] = [message]
  matrix.sendReaction.mockRejectedValueOnce(new Error('offline'))
  const pending = api.sendReaction(ROOM, '$m', 'ok')
  expect(message.reactions?.[0]?.count).toBe(3)
  await api.sendReaction(ROOM, '$m', 'ok')
  await pending
  expect(matrix.sendReaction).toHaveBeenCalledOnce()
  expect(message.reactions).toEqual([{ key: 'ok', count: 2, my: false }])
  expect(toastError).toHaveBeenCalledOnce()
})

describe('шифровать ли — правила прежнего клиента (canBeEncrypt)', () => {
  const members = (n: number) => [
    '@me:host',
    ...Array.from({ length: n - 1 }, (_, i) => `@u${i}:host`),
  ]
  const groupRoom = (joinRule?: string) => ({
    roomId: ROOM,
    loadMembersIfNeeded: async () => {},
    ...(joinRule ? { getJoinRule: () => joinRule } : {}),
  })

  beforeEach(() => isTetatetchat.mockReturnValue(false))
  // clearAllMocks подменённую комнату не сбрасывает — возвращаем личную.
  afterEach(() =>
    matrix.getRoom.mockImplementation(() => ({ roomId: ROOM, loadMembersIfNeeded: async () => {} }))
  )

  it('публичная группа — обычный m.text с txnId эхо, ключи участников не нужны', async () => {
    matrix.getRoom.mockReturnValue(groupRoom('public') as never)
    const { api, messages, crypto } = setup()
    await api.sendMessage(ROOM, 'Всем привет')
    expect(matrix.sendMessage).toHaveBeenCalledWith(ROOM, 'Всем привет', undefined, 'm1.1')
    expect(matrix.sendEncryptedTextMessage).not.toHaveBeenCalled()
    expect(crypto.collectPcryptoUsers).not.toHaveBeenCalled()
    expect(messages[ROOM]!.map((m) => [m.id, m.status])).toEqual([['$plain', 'sent']])
  })

  it('закрытая группа от 50 участников — тоже открытым текстом', async () => {
    matrix.getRoom.mockReturnValue(groupRoom('invite') as never)
    const { api, crypto } = setup()
    crypto.getOrderedMemberIds.mockReturnValue(members(50))
    await api.sendMessage(ROOM, 'Привет')
    expect(matrix.sendMessage).toHaveBeenCalledTimes(1)
    expect(matrix.sendEncryptedTextMessage).not.toHaveBeenCalled()
  })

  it('в комнате пока одна я (личный чат до прихода собеседника) — не открытым текстом', async () => {
    matrix.getRoom.mockReturnValue(groupRoom() as never)
    const { api, crypto } = setup()
    crypto.getOrderedMemberIds.mockReturnValue(['@me:host'])
    crypto.collectPcryptoUsers.mockResolvedValue([{ id: '@me:host' }])
    await api.sendMessage(ROOM, 'Привет')
    expect(matrix.sendMessage).not.toHaveBeenCalled()
    expect(matrix.sendEncryptedTextMessage).toHaveBeenCalledTimes(1)
  })

  it('закрытая группа из 49 — шифруется; участник без ключей отправку не останавливает', async () => {
    matrix.getRoom.mockReturnValue(groupRoom('invite') as never)
    const { api, messages, crypto } = setup()
    const ids = members(49)
    crypto.getOrderedMemberIds.mockReturnValue(ids)
    const withKeys = ids.slice(0, 48).map((id) => ({ id }))
    crypto.collectPcryptoUsers.mockResolvedValue(withKeys)
    await api.sendMessage(ROOM, 'Привет')
    expect(matrix.sendMessage).not.toHaveBeenCalled()
    expect(encryptKey).toHaveBeenCalledWith(expect.any(String), withKeys, 10, 2)
    expect(matrix.sendEncryptedTextMessage).toHaveBeenCalledTimes(1)
    expect(toastError).not.toHaveBeenCalled()
    expect(messages[ROOM]!.map((m) => m.status)).toEqual(['sent'])
  })

  it('профиль участника группы не загрузился — запрашиваем ещё раз и шифруем и для него', async () => {
    matrix.getRoom.mockReturnValue(groupRoom() as never)
    const { api, crypto, profileCache } = setup()
    const ids = members(3)
    crypto.getOrderedMemberIds.mockReturnValue(ids)
    crypto.collectPcryptoUsers
      .mockResolvedValueOnce(ids.slice(0, 2).map((id) => ({ id })))
      .mockResolvedValueOnce(ids.map((id) => ({ id })))
    profileCache.isUnresolved.mockReturnValue(true)
    await api.sendMessage(ROOM, 'Привет')
    expect(crypto.collectPcryptoUsers).toHaveBeenCalledTimes(2)
    expect(encryptKey).toHaveBeenCalledWith(
      expect.any(String),
      ids.map((id) => ({ id })),
      10,
      2
    )
  })
})

describe('личный чат без ключей собеседника', () => {
  it('ключей нет — «не опубликовал ключи», без второго запроса профиля', async () => {
    const { api, messages, crypto } = setup()
    crypto.collectPcryptoUsers.mockResolvedValue([{ id: '@me:host' }])
    await api.sendMessage(ROOM, 'Привет')
    expect(crypto.collectPcryptoUsers).toHaveBeenCalledTimes(1)
    expect(toastError).toHaveBeenCalledWith({ message: 'appMsg.messenger.recipientNoKeys' })
    expect(matrix.sendEncryptedDirectMessage).not.toHaveBeenCalled()
    expect(messages[ROOM]!.map((m) => m.status)).toEqual(['failed'])
  })

  it('профиль не загрузился и со второго раза — «нода не ответила», а не «нет ключей»', async () => {
    const { api, messages, crypto, profileCache } = setup()
    crypto.collectPcryptoUsers.mockResolvedValue([{ id: '@me:host' }])
    profileCache.isUnresolved.mockReturnValue(true)
    await api.sendMessage(ROOM, 'Привет')
    expect(crypto.collectPcryptoUsers).toHaveBeenCalledTimes(2)
    expect(toastError).toHaveBeenCalledWith({
      message: 'appMsg.messenger.recipientKeysUnavailable',
    })
    expect(messages[ROOM]!.map((m) => m.status)).toEqual(['failed'])
  })

  it('профиль пришёл со второго запроса — сообщение уходит зашифрованным', async () => {
    const { api, messages, crypto, profileCache } = setup()
    crypto.collectPcryptoUsers
      .mockResolvedValueOnce([{ id: '@me:host' }])
      .mockResolvedValueOnce(
        ['@me:host', '@peer:host'].map((id) => ({ id, keys: Array(12).fill('key') }))
      )
    profileCache.isUnresolved.mockReturnValue(true)
    await api.sendMessage(ROOM, 'Привет')
    expect(matrix.sendEncryptedDirectMessage).toHaveBeenCalledTimes(1)
    expect(messages[ROOM]!.map((m) => [m.id, m.status])).toEqual([['$real', 'sent']])
  })
})

describe('deleteMessage — у всех и с устройства', () => {
  const saved = (over: Partial<Message> = {}): Message => ({
    id: '$old',
    chatId: ROOM,
    senderId: '@peer:host',
    text: 'привет',
    timestamp: 1,
    read: true,
    status: 'sent',
    ...over,
  })

  it('оставляет возможность повтора при отказе уведомления архива', async () => {
    const { api, messages, archive } = setup()
    messages[ROOM] = [saved({ archived: true, localOnly: true })]
    matrix.sendArchiveRedact.mockRejectedValueOnce(new Error('HTTP 500'))
    await expect(api.deleteMessage(ROOM, '$old')).rejects.toThrow('HTTP 500')
    expect(archive.remove).not.toHaveBeenCalled()
    expect(messages[ROOM]![0]?.deleted).toBeUndefined()
    await api.deleteMessage(ROOM, '$old')
    expect(archive.remove).toHaveBeenCalledOnce()
  })

  it('удалено на сервере — отметка в ленте и стирается из копии', async () => {
    const { api, messages, archive } = setup()
    messages[ROOM] = [saved()]
    await api.deleteMessage(ROOM, '$old')
    expect(matrix.redactEvent).toHaveBeenCalledWith(ROOM, '$old', 'deleted')
    expect(messages[ROOM]![0]).toMatchObject({ deleted: { by: '@me:host' }, text: '' })
    expect(archive.remove).toHaveBeenCalledWith(ROOM, ['$old'])
  })

  it('сервер не принял удаление — сообщение остаётся, ошибка наверх', async () => {
    const { api, messages, archive } = setup()
    messages[ROOM] = [saved()]
    matrix.redactEvent.mockRejectedValueOnce(new Error('HTTP 502'))
    await expect(api.deleteMessage(ROOM, '$old')).rejects.toThrow('HTTP 502')
    expect(messages[ROOM]![0]!.deleted).toBeUndefined()
    expect(archive.remove).not.toHaveBeenCalled()
  })

  it('сообщение есть только на устройстве — сервер его не знает, а с устройства оно стирается', async () => {
    const { api, messages, archive } = setup()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    messages[ROOM] = [saved({ archived: true, localOnly: true })]
    matrix.redactEvent.mockRejectedValueOnce({ errcode: 'M_NOT_FOUND', httpStatus: 404 })
    await api.deleteMessage(ROOM, '$old')
    expect(messages[ROOM]![0]!.deleted).toBeTruthy()
    expect(archive.remove).toHaveBeenCalledWith(ROOM, ['$old'])
    // Удаление стёртого сервер собеседнику не отдаёт — для его копии своё событие.
    expect(matrix.sendArchiveRedact).toHaveBeenCalledWith(ROOM, ['$old'])
  })

  it('удаление того, что есть на сервере, своего события для копий не шлёт', async () => {
    const { api, messages } = setup()
    messages[ROOM] = [saved()]
    await api.deleteMessage(ROOM, '$old')
    expect(matrix.sendArchiveRedact).not.toHaveBeenCalled()
  })
})

describe('Правки Matrix', () => {
  const original: Message = {
    id: '$one',
    chatId: ROOM,
    senderId: '@me:host',
    status: 'sent',
    text: 'до',
    timestamp: 1,
    read: true,
    encrypted: true,
  }
  it('шифрует правку и сохраняет строку ответа', async () => {
    const { api, messages } = setup()
    messages[ROOM] = [{ ...original, replyTo: { id: '$target' } }]
    await api.editMessage(ROOM, '$one', 'после')
    expect(messages[ROOM]).toEqual([
      expect.objectContaining({
        text: 'после',
        id: '$one',
        replyTo: { id: '$target' },
        editedAt: expect.any(Number),
      }),
    ])
    expect(matrix.sendEncryptedDirectMessage).toHaveBeenCalledWith(
      ROOM,
      expect.objectContaining({ body: 'CIPHER' }),
      { 'm.relates_to': { rel_type: 'm.replace', event_id: '$one' } },
      expect.any(String)
    )
    expect(matrix.sendMessage).not.toHaveBeenCalled()
  })
  it('отказ сервера оставляет текст на месте', async () => {
    const { api, messages } = setup()
    messages[ROOM] = [{ ...original }]
    matrix.sendEncryptedDirectMessage.mockRejectedValueOnce(new Error('offline'))
    await expect(api.editMessage(ROOM, '$one', 'после')).rejects.toThrow('offline')
    expect(messages[ROOM]).toEqual([original])
  })
  it('смена группы на открытую не раскрывает текст', async () => {
    const { api, messages } = setup()
    messages[ROOM] = [{ ...original }]
    isTetatetchat.mockReturnValue(false)
    const room = { roomId: ROOM, loadMembersIfNeeded: async () => {}, getJoinRule: () => 'public' }
    matrix.getRoom.mockReturnValueOnce(room).mockReturnValueOnce(room)
    await expect(api.editMessage(ROOM, '$one', 'после')).rejects.toThrow()
    expect(matrix.sendMessage).not.toHaveBeenCalled()
  })
  it('запрещены чужие, вложения, удаленные и локальные', async () => {
    const { api, messages } = setup()
    for (const overrides of [
      { senderId: '@other:host' },
      { type: 'image' as const },
      { deleted: { by: 'me', at: 1 } },
      { localOnly: true },
    ]) {
      messages[ROOM] = [{ ...original, ...overrides }]
      await expect(api.editMessage(ROOM, '$one', 'после')).rejects.toThrow()
    }
    expect(matrix.sendEncryptedDirectMessage).not.toHaveBeenCalled()
  })
})

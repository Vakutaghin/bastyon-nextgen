import { describe, it, expect, vi } from 'vitest'
import { matrix, isTetatetchat, ROOM, LOCAL, setup } from './sending-fixture'
describe('sendMessage — эхо и копия события SDK', () => {
  it('после смены владельца поздний ответ не пишет текст в кеш нового аккаунта', async () => {
    const { api, decryptionCache } = setup()
    let owner = '@me:host'
    const client = vi.spyOn(matrix, 'getClient').mockReturnValue({ getUserId: () => owner })
    let finish!: (value: { event_id: string }) => void
    matrix.sendEncryptedDirectMessage.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      })
    )
    try {
      const pending = api.sendMessage(ROOM, 'demo')
      await vi.waitFor(() => expect(matrix.sendEncryptedDirectMessage).toHaveBeenCalled())
      owner = '@other:host'
      finish({ event_id: '$ack' })
      await pending
      expect(decryptionCache.persist).not.toHaveBeenCalledWith(owner, '$ack', 'demo')
    } finally {
      client.mockRestore()
    }
  })

  it('вышедшему собеседнику сообщение не помечается отправленным, текст остаётся для повтора', async () => {
    const { api, messages } = setup()
    const room = {
      roomId: ROOM,
      tetatet: true,
      loadMembersIfNeeded: async () => {},
      currentState: {
        getMembers: () => [
          { userId: '@me:host', membership: 'join' },
          { userId: '@peer:host', membership: 'leave' },
        ],
      },
    }
    matrix.getRoom.mockReturnValueOnce(room).mockReturnValueOnce(room)
    await api.sendMessage(ROOM, 'Черновик')
    expect(matrix.sendEncryptedDirectMessage).not.toHaveBeenCalled()
    expect(messages[ROOM]).toEqual([
      expect.objectContaining({ text: 'Черновик', status: 'failed' }),
    ])
  })

  it('эхо под id копии SDK, после ответа сервера — настоящий id, одно сообщение', async () => {
    const { api, messages, cache, decryptionCache } = setup()
    const sending = api.sendMessage(ROOM, 'Привет')
    expect(messages[ROOM]).toEqual([expect.objectContaining({ id: LOCAL, status: 'sending' })])
    await sending
    // txnId уходит в SDK — копия события получит тот же id, что у эхо.
    expect(matrix.sendEncryptedDirectMessage).toHaveBeenCalledWith(
      ROOM,
      { body: 'CIPHER', block: 10, version: 2 },
      undefined,
      'm1.1'
    )
    expect(messages[ROOM]).toEqual([
      expect.objectContaining({ id: '$real', status: 'sent', text: 'Привет' }),
    ])
    expect(cache.get(LOCAL)).toBe('Привет')
    expect(cache.get('$real')).toBe('Привет')
    expect(decryptionCache.persist).toHaveBeenCalledWith('@me:host', '$real', 'Привет')
  })

  it('SDK уже переименовал эхо (Room.localEchoUpdated) — копий не появляется', async () => {
    const { api, messages } = setup()
    matrix.sendEncryptedDirectMessage.mockImplementationOnce(async () => {
      messages[ROOM]![0]!.id = '$real'
      return { event_id: '$real' }
    })
    await api.sendMessage(ROOM, 'Привет')
    expect(messages[ROOM]!.map((m) => [m.id, m.status])).toEqual([['$real', 'sent']])
  })

  it('эхо в публичной группе получает признак открытого текста после выбора транспорта', async () => {
    isTetatetchat.mockReturnValue(false)
    const { api, messages } = setup()
    const room = { ...matrix.getRoom(), getJoinRule: () => 'public' }
    matrix.getRoom.mockReturnValueOnce(room).mockReturnValueOnce(room)
    const pending = api.sendMessage(ROOM, 'Новость')
    expect(messages[ROOM]![0]!.encrypted).toBe(true)
    await pending
    expect(messages[ROOM]![0]).toMatchObject({ id: '$plain', encrypted: false })
  })

  it('новый чат: групповой путь тоже с txnId, свой текст виден без ключа комнаты', async () => {
    isTetatetchat.mockReturnValue(false)
    const { api, messages, cache } = setup()
    await api.sendMessage(ROOM, 'Первое')
    expect(matrix.sendEncryptedTextMessage).toHaveBeenCalledWith(
      ROOM,
      {
        body: expect.stringMatching(/^[0-9a-f]{32}$/),
        hash: 'e2f47923639f7e584cf9c8c8bc729a70',
        block: 10,
      },
      undefined,
      'm1.1'
    )
    expect(matrix.sendStateEvent).toHaveBeenCalledWith(
      ROOM,
      'm.room.encryption',
      { keys: 'CIPHER', version: 2, hash: 'e2f47923639f7e584cf9c8c8bc729a70', block: 10 },
      'pcrypto.me.e2f47923639f7e584cf9c8c8bc729a70'
    )
    expect(cache.get('$group')).toBe('Первое')
    expect(messages[ROOM]!.map((m) => m.id)).toEqual(['$group'])
  })

  it('не ушло, копии в SDK нет (перезапуск) — шифруем заново, но под прежним txnId', async () => {
    const { api, messages } = setup()
    matrix.sendEncryptedDirectMessage.mockRejectedValueOnce(new Error('offline'))
    await api.sendMessage(ROOM, 'Привет')
    expect(messages[ROOM]).toEqual([expect.objectContaining({ id: LOCAL, status: 'failed' })])

    // Новый txnId был бы m2.2: сервер не узнал бы транзакцию, если первая дошла.
    matrix.makeTxnId.mockReturnValueOnce('m2.2')
    await api.retryMessage(ROOM, LOCAL)
    expect(matrix.sendEncryptedDirectMessage).toHaveBeenLastCalledWith(
      ROOM,
      expect.anything(),
      undefined,
      'm1.1'
    )
    expect(matrix.makeTxnId).toHaveBeenCalledTimes(1)
    expect(messages[ROOM]!.map((m) => [m.id, m.status])).toEqual([['$real', 'sent']])
  })

  it('повтор, а сообщение на деле дошло (синк принёс событие с этим txnId) — второй раз не уходит', async () => {
    const { api, messages, outbox } = setup()
    matrix.sendEncryptedDirectMessage.mockRejectedValueOnce(new Error('timeout'))
    await api.sendMessage(ROOM, 'Привет')
    const arrived = { getId: () => '$real', getUnsigned: () => ({ transaction_id: 'm1.1' }) }
    matrix.getRoom.mockReturnValueOnce({
      roomId: ROOM,
      getLiveTimeline: () => ({ getEvents: () => [arrived] }),
    } as never)
    await api.retryMessage(ROOM, LOCAL)
    expect(matrix.sendEncryptedDirectMessage).toHaveBeenCalledTimes(1)
    expect(messages[ROOM]!.map((m) => [m.id, m.status])).toEqual([['$real', 'sent']])
    expect(outbox.forgotten).toEqual([LOCAL])
  })

  it('копия ещё в пути — повтор ничего не шлёт и не трогает сообщение', async () => {
    const { api, messages } = setup()
    matrix.sendEncryptedDirectMessage.mockRejectedValueOnce(new Error('offline'))
    await api.sendMessage(ROOM, 'Привет')
    matrix.getRoom.mockReturnValueOnce({
      roomId: ROOM,
      getEventForTxnId: (txn: string) => (txn === 'm1.1' ? { status: 'sending' } : undefined),
    } as never)
    await api.retryMessage(ROOM, LOCAL)
    expect(matrix.sendEncryptedDirectMessage).toHaveBeenCalledTimes(1)
    expect(messages[ROOM]!.map((m) => [m.id, m.status])).toEqual([[LOCAL, 'failed']])
  })

  it('id без txnId (не эхо) — повтор с новым txnId, запись на устройстве переезжает', async () => {
    const { api, messages, outbox } = setup()
    messages[ROOM] = [
      {
        id: 'legacy-1',
        chatId: ROOM,
        senderId: '@me:host',
        text: 'Привет',
        type: 'text',
        rawContent: null,
        timestamp: 1,
        read: true,
        status: 'failed',
      },
    ]
    matrix.makeTxnId.mockReturnValueOnce('m2.2')
    await api.retryMessage(ROOM, 'legacy-1')
    expect(matrix.sendEncryptedDirectMessage).toHaveBeenLastCalledWith(
      ROOM,
      expect.anything(),
      undefined,
      'm2.2'
    )
    expect(messages[ROOM]!.map((m) => [m.id, m.status])).toEqual([['$real', 'sent']])
    expect(outbox.forgotten).toEqual([`~${ROOM}:m2.2`, 'legacy-1'])
  })

  it('запрос оборвался, а копия в SDK «не ушла» — повтор той же копией, с прежним txnId', async () => {
    const { api, messages } = setup()
    matrix.sendEncryptedDirectMessage.mockRejectedValueOnce(new Error('connection reset'))
    await api.sendMessage(ROOM, 'Привет')

    const unsent = { status: 'not_sent' }
    const resendEvent = vi.fn(async () => ({ event_id: '$real' }))
    const getClient = matrix.getClient
    matrix.getClient = () => ({ getUserId: () => '@me:host', resendEvent }) as never
    matrix.getRoom.mockReturnValueOnce({
      roomId: ROOM,
      findEventById: (id: string) => (id === LOCAL ? unsent : undefined),
    } as never)
    try {
      await api.retryMessage(ROOM, LOCAL)
    } finally {
      matrix.getClient = getClient
    }

    expect(resendEvent).toHaveBeenCalledWith(unsent, expect.objectContaining({ roomId: ROOM }))
    // Заново не шифровали и новой транзакции не открывали.
    expect(matrix.sendEncryptedDirectMessage).toHaveBeenCalledTimes(1)
    expect(matrix.makeTxnId).toHaveBeenCalledTimes(1)
    expect(messages[ROOM]!.map((m) => [m.id, m.status])).toEqual([['$real', 'sent']])
  })
})

describe('неотправленный текст на устройстве', () => {
  it('не ушло — сохраняется; повтор удался — забывается под прежним id', async () => {
    const { api, outbox } = setup()
    matrix.sendEncryptedDirectMessage.mockRejectedValueOnce(new Error('offline'))
    await api.sendMessage(ROOM, 'Привет')
    expect(outbox.kept).toEqual([LOCAL])

    matrix.makeTxnId.mockReturnValueOnce('m2.2')
    await api.retryMessage(ROOM, LOCAL)
    expect(outbox.forgotten).toEqual([LOCAL])
    expect(outbox.kept).toEqual([LOCAL])
  })

  it('повтор снова не удался — остаётся под тем же id и txnId', async () => {
    const { api, outbox, messages } = setup()
    matrix.sendEncryptedDirectMessage.mockRejectedValue(new Error('offline'))
    try {
      await api.sendMessage(ROOM, 'Привет')
      matrix.makeTxnId.mockReturnValueOnce('m2.2')
      await api.retryMessage(ROOM, LOCAL)
    } finally {
      matrix.sendEncryptedDirectMessage.mockReset()
      matrix.sendEncryptedDirectMessage.mockResolvedValue({ event_id: '$real' })
    }
    expect(messages[ROOM]!.map((m) => [m.id, m.status])).toEqual([[LOCAL, 'failed']])
    expect(outbox.kept).toEqual([LOCAL, LOCAL])
    expect(outbox.forgotten).toEqual([])
  })

  it('«Удалить» у неотправленного — из ленты, с устройства и копию в SDK', async () => {
    const { api, outbox, messages } = setup()
    matrix.sendEncryptedDirectMessage.mockRejectedValueOnce(new Error('offline'))
    await api.sendMessage(ROOM, 'Привет')

    const unsent = { status: 'not_sent' }
    const cancelPendingEvent = vi.fn()
    const getClient = matrix.getClient
    matrix.getClient = () => ({ getUserId: () => '@me:host', cancelPendingEvent }) as never
    matrix.getRoom.mockReturnValueOnce({
      roomId: ROOM,
      findEventById: (id: string) => (id === LOCAL ? unsent : undefined),
    } as never)
    try {
      await api.discardMessage(ROOM, LOCAL)
    } finally {
      matrix.getClient = getClient
    }
    expect(messages[ROOM]).toEqual([])
    expect(cancelPendingEvent).toHaveBeenCalledWith(unsent)
    expect(outbox.forgotten).toEqual([LOCAL])
  })

  it('отправленное «Удалить неотправленное» не трогает', async () => {
    const { api, outbox, messages } = setup()
    await api.sendMessage(ROOM, 'Привет')
    await api.discardMessage(ROOM, '$real')
    expect(messages[ROOM]!.map((m) => m.id)).toEqual(['$real'])
    expect(outbox.forgotten).toEqual([])
  })
})

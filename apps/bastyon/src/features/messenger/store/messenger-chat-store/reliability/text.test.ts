import { it, expect, vi } from 'vitest'
import { matrix, isTetatetchat, ROOM, LOCAL, setup } from '../sending-fixture'
import { useMessageSending } from '../use-message-sending'

it('MSG-01: очередь не передает текст следующему аккаунту', async () => {
  const { crypto, outbox, messages } = setup()
  const authStore = { isUserAuthenticated: true, address: 'Alice' }
  const currentUser = { value: { id: '@alice:host', name: 'Alice' } }
  const ctx = { messages, authStore, currentUser, uiStore: {}, profileCache: {} }
  const api = useMessageSending(ctx as never, crypto as never, outbox as never)
  const room = { ...matrix.getRoom(), getJoinRule: () => 'public' }
  matrix.getRoom.mockReturnValue(room)
  isTetatetchat.mockReturnValue(false)
  matrix.makeTxnId.mockReturnValueOnce('one').mockReturnValueOnce('two')
  let resume!: () => void
  const gate = new Promise<void>((ok) => {
    resume = ok
  })
  const client = vi.spyOn(matrix, 'getClient').mockReturnValue({ getUserId: () => '@alice:host' })
  matrix.sendMessage.mockImplementationOnce(async () => {
    await gate
    return { event_id: '$one' }
  })
  try {
    const first = api.sendMessage(ROOM, 'one')
    await vi.waitFor(() => expect(matrix.sendMessage).toHaveBeenCalledTimes(1))
    const second = api.sendMessage(ROOM, 'two')
    delete messages[ROOM]
    currentUser.value = { id: '@bob:host', name: 'Bob' }
    authStore.address = 'Bob'
    client.mockReturnValue({ getUserId: () => '@bob:host' })
    resume()
    await Promise.allSettled([first, second])
    expect(matrix.sendMessage).toHaveBeenCalledTimes(1)
  } finally {
    resume()
    client.mockRestore()
  }
})

it('MSG-02: при повторе текста сохраняется требование шифрования', async () => {
  const { api, messages } = setup()
  isTetatetchat.mockReturnValue(false)
  let rule = 'invite'
  const room = { ...matrix.getRoom(), getJoinRule: () => rule }
  matrix.getRoom.mockReturnValue(room)
  matrix.sendEncryptedTextMessage.mockRejectedValueOnce(new Error('offline'))
  await api.sendMessage(ROOM, 'demo')
  expect(matrix.sendEncryptedTextMessage).toHaveBeenCalledOnce()
  expect(messages[ROOM]![0]).toMatchObject({ status: 'failed', encrypted: true })
  rule = 'public'
  await api.retryMessage(ROOM, LOCAL)
  expect(matrix.sendMessage).not.toHaveBeenCalled()
})
it('logout and login as the same user invalidate a suspended send', async () => {
  const { crypto, outbox, messages } = setup()
  let epoch = 1
  const ctx = {
    messages,
    session: () => epoch,
    authStore: { address: 'A' },
    currentUser: { value: { id: '@me:host', name: 'A' } },
    uiStore: {},
    profileCache: {},
  }
  const api = useMessageSending(ctx as never, crypto as never, outbox as never)
  const send = api.sendMessage(ROOM, 'private')
  epoch++
  await send
  expect(matrix.joinIfInvited).not.toHaveBeenCalled()
  expect(matrix.sendEncryptedDirectMessage).not.toHaveBeenCalled()
  expect(outbox.kept).toEqual([])
})
it('49 to 50 participants cannot downgrade a retry', async () => {
  const { api, crypto } = setup()
  isTetatetchat.mockReturnValue(false)
  const room = { ...matrix.getRoom(), getJoinRule: () => 'invite' }
  matrix.getRoom.mockReturnValue(room)
  const ids = ['@me:host', ...Array.from({ length: 48 }, (_, i) => '@peer' + i + ':host')]
  crypto.getOrderedMemberIds.mockReturnValue(ids)
  matrix.sendEncryptedTextMessage.mockRejectedValueOnce(new Error('offline'))
  await api.sendMessage(ROOM, 'private')
  expect(matrix.sendEncryptedTextMessage).toHaveBeenCalledOnce()
  ids.push('@extra:host')
  await api.retryMessage(ROOM, LOCAL)
  expect(matrix.sendMessage).not.toHaveBeenCalled()
})

it('a late confirmation is never saved to the next account', async () => {
  const { api, cache, decryptionCache } = setup()
  const client = vi.spyOn(matrix, 'getClient')
  matrix.sendEncryptedDirectMessage.mockImplementationOnce(async () => {
    client.mockReturnValue({ getUserId: () => '@bob:host' })
    return { event_id: '$late' }
  })
  try {
    await api.sendMessage(ROOM, 'private')
    expect(matrix.sendEncryptedDirectMessage).toHaveBeenCalledOnce()
    expect(cache.has('$late')).toBe(false)
    expect(decryptionCache.persist).not.toHaveBeenCalled()
  } finally {
    client.mockRestore()
  }
})

it.each(['reply', 'edit'])(
  'does not dispatch a pending %s from a different account',
  async (kind) => {
    const { api, messages } = setup()
    messages[ROOM] = [
      {
        id: '$original',
        chatId: ROOM,
        senderId: '@me:host',
        text: 'before',
        status: 'sent',
        timestamp: 1,
        read: true,
        encrypted: true,
      },
    ]
    const pending =
      kind === 'reply'
        ? api.replyToMessage(ROOM, 'after', '$original')
        : api.editMessage(ROOM, '$original', 'after')
    const spy = vi.spyOn(matrix, 'getClient').mockReturnValue({ getUserId: () => '@other:host' })
    try {
      await expect(pending).rejects.toThrow('Chat session changed')
      expect(matrix.sendEncryptedDirectMessage).not.toHaveBeenCalled()
      expect(matrix.sendMessage).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  }
)

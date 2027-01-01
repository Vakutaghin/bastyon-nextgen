import { it, expect } from 'vitest'
import { room, matrix, chat, setup } from '../media-sending-fixture'

it('MSG-02: закрытая группа стала публичной, файл не уходит в открытом виде', async () => {
  const { api, messages } = setup()
  chat.direct = false

  matrix.sendFile.mockRejectedValueOnce(new Error('offline'))
  await api.sendFile(room.roomId, new File(['x'], 'demo.txt', { type: 'text/plain' }))
  const id = messages[room.roomId]![0]!.id
  expect((matrix.sendFile.mock.calls[0]![1] as { secrets?: unknown }).secrets).toBeTruthy()
  room.getJoinRule.mockReturnValue('public')
  await api.retryMedia(room.roomId, id)
  expect(
    matrix.sendFile.mock.calls.every(([, data]) => !!(data as { secrets?: unknown }).secrets)
  ).toBe(true)
})

it('MSG-11: при отсутствии профиля адресата личный файл остается в очереди', async () => {
  const { api, chatCrypto, messages } = setup()
  chatCrypto.collectPcryptoUsers.mockResolvedValue([{ id: '@me:host', keys: Array(12).fill('x') }])
  await api.sendFile(room.roomId, new File(['x'], 'demo.txt', { type: 'text/plain' }))
  expect(matrix.sendFile).not.toHaveBeenCalled()
  expect(messages[room.roomId]![0]?.status).toBe('failed')
})

it('rejects an incomplete key set before uploading private media', async () => {
  const { api, chatCrypto } = setup()
  chatCrypto.collectPcryptoUsers.mockResolvedValue([
    { id: '@me:host', keys: Array(12).fill('x') },
    { id: '@peer:host', keys: ['short'] },
  ])
  await api.sendFile(room.roomId, new File(['x'], 'demo.txt', { type: 'text/plain' }))
  expect(matrix.sendFile).not.toHaveBeenCalled()
})

it('drops prepared video when the user changes during metadata extraction', async () => {
  const { api, messages } = setup()
  matrix.getClient.mockReturnValue({ getUserId: () => '@me:host' })
  const preparing = api.sendVideo(room.roomId, new Blob(['video']))
  matrix.getClient.mockReturnValue({ getUserId: () => '@other:host' })
  await preparing
  expect(matrix.sendVideo).not.toHaveBeenCalled()
  expect(matrix.uploadContent).not.toHaveBeenCalled()
  expect(messages[room.roomId]).toBeUndefined()
})

import { h, SELF, BOB } from './reticulum-fixture'
import { expect, it, vi } from 'vitest'
import { useMeshChatStore } from './mesh-chat-store'
import { useMeshRoutesStore } from './mesh-routes-store'
import { useReticulumStore } from './reticulum-store'

async function start() {
  const rns = useReticulumStore()
  await rns.start()
  const chat = useMeshChatStore()
  const id = await chat.ensureLxmfDialog(SELF, BOB, 'Bob')
  return { rns, chat, id }
}

it('does not replay a command without a response after 60 seconds, even on a late result', async () => {
  const { rns, chat, id } = await start()
  let finish!: (v: { id: string }) => void
  h.rns.send.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    await chat.send(id, 'lost reply')
    await vi.advanceTimersByTimeAsync(60_000)
    const msg = chat.messages[id]![0]!
    expect(msg).toMatchObject({ status: 'failed', error: 'delivery_unknown' })
    expect(chat.messengerDialogs[0]?.lastMessage).toMatchObject({
      status: 'failed',
      deliveryUnknown: true,
    })
    expect(await chat.retry(id, msg.id)).toBe(false)
    expect(await chat.retry(id, msg.id, async () => false)).toBe(false)
    expect(h.rns.send).toHaveBeenCalledTimes(1)
    expect(await chat.retry(id, msg.id, async () => true)).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    finish({ id: 'late' })
    await vi.advanceTimersByTimeAsync(1)
    chat.updateLxmfState('late', 'delivered')
    expect(msg).toMatchObject({ status: 'sending', lxmfId: 'msg-1' })
    chat.updateLxmfState('msg-1', 'delivered')
    expect(msg.status).toBe('delivered')
    expect(h.rns.send).toHaveBeenCalledTimes(2)
  } finally {
    vi.useRealTimers()
    await rns.stop()
  }
})

it('accepts a late delivery while asking about a retry after 15 minutes of silence', async () => {
  const { rns, chat, id } = await start()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    await chat.send(id, 'no receipt')
    await vi.advanceTimersByTimeAsync(15 * 60_000)
    const msg = chat.messages[id]![0]!
    expect(msg).toMatchObject({ status: 'failed', error: 'delivery_unknown' })
    expect(
      await chat.retry(id, msg.id, async () => {
        chat.updateLxmfState('msg-1', 'delivered')
        return true
      })
    ).toBe(false)
    expect(msg.status).toBe('delivered')
    expect(chat.messengerDialogs[0]?.lastMessage).toMatchObject({
      status: 'delivered',
      deliveryUnknown: false,
    })
    expect(h.rns.send).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
    await rns.stop()
  }
})

it('binds attachment retries to the original signed route, including while confirming', async () => {
  const { rns, chat, id } = await start()
  const routes = useMeshRoutesStore()
  routes.ensureLoaded()
  routes.routes.test = {
    lxmf: { contact: 'test', binding: { net: 'lxmf', dest: BOB, sig: 'first', ts: 1 } },
  } as never
  vi.spyOn(routes, 'customFor').mockResolvedValue(undefined)
  await chat.sendAttachments(id, [
    { kind: 'file', name: 'test.txt', mime: 'text/plain', data: new Uint8Array([1]) },
  ])
  const msg = chat.messages[id]![0]!
  await vi.waitFor(() => expect(msg.lxmfId).toBe('msg-1'))
  chat.updateLxmfState('msg-1', 'failed')
  expect(chat.messengerMessages(id)[0]?.deliveryUnknown).toBe(true)
  expect(
    await chat.retry(id, msg.id + '#0', async () => {
      expect(await chat.retry(id, msg.id, async () => true)).toBe(false)
      routes.routes.test!.lxmf!.binding.sig = 'replacement'
      return true
    })
  ).toBe(false)
  expect(h.rns.send).toHaveBeenCalledTimes(1)
  await rns.stop()
})

it('keeps a definite pre-send refusal retryable without asking about a duplicate', async () => {
  const { rns, chat, id } = await start()
  h.rns.send.mockRejectedValueOnce({ code: 'rns_not_running' })
  await chat.send(id, 'before')
  const msg = chat.messages[id]![0]!
  await vi.waitFor(() => expect(msg.error).toBe('rns_not_running'))
  const ask = vi.fn(async () => false)
  expect(await chat.retry(id, msg.id, ask)).toBe(true)
  expect(ask).not.toHaveBeenCalled()
  await vi.waitFor(() => expect(h.rns.send).toHaveBeenCalledTimes(2))
  await rns.stop()
})

it('cancels a queued message if its binding disappears while preparing the send', async () => {
  const { rns, chat, id } = await start()
  const routes = useMeshRoutesStore()
  routes.ensureLoaded()
  routes.routes.test = {
    lxmf: { contact: 'test', binding: { net: 'lxmf', dest: BOB, sig: 'first', ts: 1 } },
  } as never
  vi.spyOn(routes, 'customFor').mockImplementationOnce(async () => {
    routes.forget('test', 'lxmf')
    return undefined
  })
  await chat.send(id, 'queued')
  await vi.waitFor(() =>
    expect(chat.messages[id]![0]).toMatchObject({ status: 'failed', error: 'not_connected' })
  )
  expect(await chat.retry(id, chat.messages[id]![0]!.id)).toBe(false)
  expect(h.rns.send).not.toHaveBeenCalled()
  await rns.stop()
})

it('keeps the original delivery uncertain if a later attempt is refused locally', async () => {
  const { rns, chat, id } = await start()
  h.rns.send
    .mockRejectedValueOnce({ code: 'mesh_module_stopped' })
    .mockRejectedValueOnce({ code: 'rns_not_running' })
  await chat.send(id, 'lost command response')
  const msg = chat.messages[id]![0]!
  await vi.waitFor(() => expect(msg.error).toBe('delivery_unknown'))
  expect(await chat.retry(id, msg.id, async () => true)).toBe(true)
  await vi.waitFor(() => expect(msg.status).toBe('failed'))
  expect(await chat.retry(id, msg.id)).toBe(false)
  expect(h.rns.send).toHaveBeenCalledTimes(2)
  await rns.stop()
})

it('drops the queued part and ignores a late ACK after local deletion', async () => {
  const { chat, id, rns } = await start()
  let finish!: (v: { id: string }) => void
  h.rns.send.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  await chat.send(id, 'first')
  await vi.waitFor(() => expect(h.rns.send).toHaveBeenCalledTimes(1))
  await chat.send(id, 'second')
  const [first, second] = chat.messages[id]!
  await chat.deleteMessage(id, second!.id)
  await chat.deleteMessage(id, first!.id)
  finish({ id: 'late' })
  await new Promise((resolve) => setTimeout(resolve, 10))
  chat.updateLxmfState('late', 'delivered')
  expect(h.rns.send).toHaveBeenCalledTimes(1)
  expect(chat.messengerMessages(id)).toEqual([])
  expect(await chat.exportMessages(id)).toEqual([])
  expect(await chat.retry(id, second!.id)).toBe(false)
  await rns.stop()
})

it('checks a block placed after preparing an LXMF return address before entering the native queue', async () => {
  const { rns, chat, id } = await start()
  const routes = useMeshRoutesStore()
  routes.ensureLoaded()
  routes.routes.test = {
    lxmf: { contact: 'test', binding: { net: 'lxmf', dest: BOB, sig: 'first', ts: 1 } },
  } as never
  vi.spyOn(routes, 'customFor').mockImplementationOnce(async () => {
    routes.setLxmfRule(BOB, 'block')
    return { kind: 'bastyon.binding/1', data: '{}' }
  })
  await chat.send(id, 'never sent')
  await vi.waitFor(() =>
    expect(chat.messages[id]![0]).toMatchObject({ status: 'failed', error: 'not_connected' })
  )
  expect(h.rns.send).not.toHaveBeenCalled()
  await rns.stop()
})

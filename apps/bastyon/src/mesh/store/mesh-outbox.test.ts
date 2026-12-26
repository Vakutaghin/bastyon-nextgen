import { h, SELF, BOB, trackIncoming } from './reticulum-fixture'
import { db } from '@/db/database'
import { describe, it, expect, vi } from 'vitest'
import { LXMF_MAX_ATTACHMENT_BYTES, useMeshChatStore } from './mesh-chat-store'
import { useReticulumStore } from './reticulum-store'
describe('LXMF outbox', () => {
  it('keeps LXMF attachments and shows them as pictures and files', async () => {
    const rns = useReticulumStore()
    await rns.start()
    const finishIncoming = trackIncoming()
    h.rns.onEvent!({
      kind: 'message',
      id: 'm-att',
      from: BOB,
      title: '',
      content: 'смотри',
      timestamp: 1_790_000_000,
      signed: true,
      method: 'direct',
      attachments: [
        { kind: 'image', name: 'image.webp', mime: 'image/webp', data: 'UklGRg==' },
        { kind: 'file', name: 'plan.txt', mime: 'application/octet-stream', data: 'cGxhbg==' },
      ],
    })
    const chat = useMeshChatStore()
    await finishIncoming()
    expect(chat.dialogs).toHaveLength(1)
    const id = chat.dialogs[0]!.id
    expect(chat.dialogs[0]!.lastText).toBe('смотри')
    await chat.openDialog(id)
    const shown = chat.messengerMessages(id)
    expect(shown.map((m) => [m.type, m.text])).toEqual([
      ['image', 'image.webp'],
      ['file', 'plan.txt'],
      ['text', 'смотри'],
    ])
    expect(shown[0]!.url).toMatch(/^blob:/)
    expect(shown[1]!.info).toMatchObject({ name: 'plan.txt', size: 4 })
    // Байты лежат в базе — после перезапуска картинка на месте.
    const saved = await db.meshMessages.toArray()
    expect(Array.from(saved[0]!.attachments![1]!.data)).toEqual(
      [...'plan'].map((c) => c.charCodeAt(0))
    )
  })

  it('sends attachments through the node, within the size limit', async () => {
    const rns = useReticulumStore()
    await rns.start()
    const chat = useMeshChatStore()
    const id = await chat.ensureLxmfDialog(SELF, BOB, 'Боб')
    const photo = {
      kind: 'image' as const,
      name: 'photo.jpg',
      mime: 'image/jpeg',
      data: new Uint8Array([1, 2, 3]),
    }
    expect(await chat.sendAttachments(id, [photo], 'подпись')).toEqual({ ok: true })
    await vi.waitFor(() =>
      expect(h.rns.send).toHaveBeenCalledWith(
        BOB,
        'подпись',
        'auto',
        '',
        [{ kind: 'image', name: 'photo.jpg', mime: 'image/jpeg', data: 'AQID' }],
        undefined
      )
    )
    expect(chat.dialogs.find((d) => d.id === id)!.lastText).toBe('подпись')
    const huge = { ...photo, data: new Uint8Array(LXMF_MAX_ATTACHMENT_BYTES + 1) }
    expect(await chat.sendAttachments(id, [huge])).toEqual({ ok: false, error: 'too_large' })

    // Не ушло — «Повторить» у картинки повторяет всё сообщение.
    const shown = chat.messengerMessages(id)
    h.rns.onEvent!({ kind: 'state', id: 'msg-1', state: 'failed' })
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]!.status).toBe('failed'))
    expect(await chat.retry(id, shown[0]!.id, async () => true)).toBe(true)
    await vi.waitFor(() => expect(h.rns.send).toHaveBeenCalledTimes(2))
  })

  it('makes a paper message and keeps it in the chat', async () => {
    const rns = useReticulumStore()
    await rns.start()
    const chat = useMeshChatStore()
    const id = await chat.ensureLxmfDialog(SELF, BOB, 'Боб')
    expect(await chat.sendPaper(id, '  на бумаге  ')).toEqual({ ok: true, uri: 'lxm://cGFwZXI' })
    expect(h.rns.paper).toHaveBeenCalledWith(BOB, 'на бумаге')
    expect(chat.messengerMessages(id).map((m) => [m.text, m.status])).toEqual([
      ['на бумаге', 'sent'],
    ])
    expect(await chat.sendPaper(id, ' ')).toEqual({ ok: false, error: 'empty' })
  })

  it('sends through the node and follows the delivery state', async () => {
    const rns = useReticulumStore()
    await rns.start()
    const chat = useMeshChatStore()
    const id = await chat.ensureLxmfDialog(SELF, BOB, 'Боб')
    expect(chat.canSend(id)).toBe(true)
    expect(chat.textLimit(id)).toBe(8000)
    expect(await chat.send(id, 'как дела?')).toEqual({ ok: true })
    await vi.waitFor(() =>
      expect(h.rns.send).toHaveBeenCalledWith(BOB, 'как дела?', 'auto', '', [], undefined)
    )
    h.rns.onEvent!({ kind: 'state', id: 'msg-1', state: 'sent' })
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]!.status).toBe('sent'))
    h.rns.onEvent!({ kind: 'state', id: 'msg-1', state: 'delivered' })
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]!.status).toBe('delivered'))

    await rns.stop()
    expect(chat.canSend(id)).toBe(false)
  })
})

it('sends and resolves LXMF relations by verified message hash including attachment-only targets', async () => {
  const rns = useReticulumStore()
  await rns.start()
  const chat = useMeshChatStore()
  const hash = 'ab'.repeat(32)
  const original = {
    kind: 'message' as const,
    id: hash,
    from: BOB,
    title: '',
    content: '',
    timestamp: 1790000000,
    signed: true,
    method: 'direct' as const,
    attachments: [{ kind: 'file' as const, name: 'x.txt', mime: 'text/plain', data: 'eA==' }],
  }
  await chat.receiveLxmf(original, SELF, 'Bob')
  const id = chat.dialogs[0]!.id
  await chat.openDialog(id)
  const first = chat.messengerMessages(id)[0]!
  expect(first.meshReplyable).toBe(true)
  expect(await chat.send(id, 'reply', { replyTo: first.id })).toEqual({ ok: true })
  expect(await chat.react(id, first.id, '+')).toBe(true)
  await vi.waitFor(() => expect(h.rns.send).toHaveBeenCalledTimes(2))
  for (const [i, kind] of ['reply', 'reaction'].entries()) {
    const custom = h.rns.send.mock.calls[i]![5] as { kind: string; data: string }
    expect(JSON.parse(custom.data)).toEqual({ relation: { kind, target: hash } })
    await chat.receiveLxmf(
      {
        ...original,
        id: String(i).repeat(64),
        content: kind === 'reply' ? 'answer' : '+',
        attachments: [],
        custom,
      },
      SELF,
      'Bob'
    )
  }
  const messages = chat.messengerMessages(id)
  expect(messages.map((m) => m.text)).toEqual(['x.txt', 'reply', 'answer'])
  expect(messages.slice(1).every((m) => m.replyTo?.id === first.id)).toBe(true)
  expect(messages[0]!.reactions).toEqual([{ key: '+', count: 2, my: true }])
  expect(await chat.send(id, 'wrong', { replyTo: 'not in this conversation' })).toMatchObject({
    ok: false,
  })
  expect(await chat.react(id, 'missing', '+')).toBe(false)
})

it.each(['failed', 'delivered'])(
  'handles state %s before the native command returns',
  async (state) => {
    await useReticulumStore().start()
    const chat = useMeshChatStore()
    const id = await chat.ensureLxmfDialog(SELF, BOB, 'Bob')
    h.rns.send.mockImplementationOnce(async () => {
      h.rns.onEvent!({ kind: 'state', id: 'early', state })
      return { id: 'early' }
    })
    await chat.send(id, 'test')
    await vi.waitFor(() => expect(chat.messages[id]?.[0]?.status).toBe(state))
  }
)
it('marks interrupted sends as unknown, ignores stale results and never auto retries', async () => {
  const rns = useReticulumStore()
  await rns.start()
  const emit = h.rns.onEvent!
  const chat = useMeshChatStore()
  const id = await chat.ensureLxmfDialog(SELF, BOB, 'Bob')
  await chat.send(id, 'test')
  await vi.waitFor(() => expect(chat.messages[id]?.[0]?.lxmfId).toBe('msg-1'))
  await rns.stop()
  await rns.start()
  emit({ kind: 'state', id: 'msg-1', state: 'delivered' })
  expect(chat.messages[id]?.[0]).toMatchObject({ status: 'failed', error: 'delivery_unknown' })
  expect(h.rns.send).toHaveBeenCalledTimes(1)
})

it('releases the queue on stop even if the native send never returns', async () => {
  const rns = useReticulumStore()
  await rns.start()
  const chat = useMeshChatStore()
  const id = await chat.ensureLxmfDialog(SELF, BOB, 'Bob')
  h.rns.send.mockImplementationOnce(() => new Promise(() => {}))
  await chat.send(id, 'test')
  await vi.waitFor(() => expect(h.rns.send).toHaveBeenCalledTimes(1))
  await rns.stop()
  const first = chat.messages[id]![0]!
  expect(first).toMatchObject({ status: 'failed', error: 'delivery_unknown' })
  await rns.start()
  expect(await chat.retry(id, first.id, async () => true)).toBe(true)
  await vi.waitFor(() => expect(first.lxmfId).toBe('msg-1'))
  expect(h.rns.send).toHaveBeenCalledTimes(2)
  await rns.stop()
})

it('retains the only copy in memory on quota failure and acknowledges only after saving', async () => {
  const chat = useMeshChatStore()
  const id = await chat.ensureLxmfDialog(SELF, BOB, 'Bob')
  const packet = {
    kind: 'message' as const,
    id: 'ab'.repeat(32),
    from: BOB,
    content: 'hello',
    title: '',
    timestamp: 4,
    signed: true,
    method: 'propagated',
    receipt: 'dd'.repeat(32),
  }
  const spy = vi
    .spyOn(db.meshMessages, 'add')
    .mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))
  try {
    await chat.receiveLxmf(packet, SELF, 'B')
    await chat.openDialog(id, { routed: true })
    expect(chat.messages[id]).toHaveLength(1)
    expect(h.rns.stored).not.toHaveBeenCalled()
    await chat.receiveLxmf(packet, SELF, 'B')
    expect(spy).toHaveBeenCalledTimes(2)
    expect(h.rns.stored).toHaveBeenCalledWith(packet.receipt)
    expect(chat.messages[id]).toHaveLength(1)
    expect(await db.meshMessages.count()).toBe(1)
    expect(chat.dialogs[0]!.unread).toBe(1)
  } finally {
    spy.mockRestore()
    chat.reset()
  }
})
it('exports old ranges independent of the open window with equal timestamps and cancellation', async () => {
  const chat = useMeshChatStore()
  const id = await chat.ensureLxmfDialog(SELF, BOB, 'Bob')
  await db.meshMessages.bulkAdd(
    Array.from({ length: 1200 }, (_, i) => ({
      account: h.auth.address!,
      dialogId: id,
      id: 'm' + i,
      dedupKey: 'k' + i,
      senderTs: 1,
      ts: Math.floor(i / 3),
      senderName: null,
      senderId: 'me',
      text: 'line',
      status: 'sent' as const,
      mine: true,
    }))
  )
  expect(await chat.exportMessages(id, { since: 0, until: 5 })).toHaveLength(15)
  await chat.openDialog(id)
  expect(chat.messages[id]).toHaveLength(500)
  await chat.loadOlder(id)
  await chat.loadOlder(id)
  expect(new Set(chat.messages[id]?.map((m) => m.id)).size).toBe(1200)
  expect(chat.hasOlder(id)).toBe(false)
  expect(new Set((await chat.exportMessages(id)).map((m) => m.id)).size).toBe(1200)
  let checks = 0
  await expect(
    chat.exportMessages(id, {
      check: () => {
        if (++checks === 2) throw new Error('cancel')
      },
    })
  ).rejects.toThrow('cancel')
}, 60000)

it('cancels export if the active account changes before the dialog store resets', async () => {
  const chat = useMeshChatStore()
  const id = await chat.ensureLxmfDialog(SELF, BOB, 'Bob')
  await expect(
    chat.exportMessages(id, {
      check: () => {
        h.auth.address = 'PSecondTestAccount'
      },
    })
  ).rejects.toThrow('Mesh account changed')
})

it('exposes a failed reaction for retry and counts it only after resending', async () => {
  const chat = useMeshChatStore()
  await useReticulumStore().start()
  await chat.receiveLxmf(
    {
      kind: 'message',
      id: 'aa'.repeat(32),
      from: BOB,
      content: 'hello',
      title: '',
      timestamp: 4,
      signed: true,
      method: 'direct',
    },
    SELF,
    'B'
  )
  const id = chat.dialogs[0]!.id
  await chat.openDialog(id)
  h.rns.send.mockRejectedValueOnce(new Error('offline'))
  await chat.react(id, chat.messages[id]![0]!.id, '+')
  await vi.waitFor(() => expect(chat.messengerMessages(id)[1]?.status).toBe('failed'))
  expect(chat.messengerMessages(id)[0]?.reactions).toBeUndefined()
  const failed = chat.messengerMessages(id)[1]!
  expect(await chat.retry(id, failed.id, async () => true)).toBe(true)
  await vi.waitFor(() => expect(h.rns.send).toHaveBeenCalledTimes(2))
  h.rns.onEvent!({ kind: 'state', id: 'msg-1', state: 'delivered' })
  expect(chat.messengerMessages(id)).toHaveLength(1)
  expect(chat.messengerMessages(id)[0]?.reactions).toEqual([{ key: '+', count: 1, my: true }])
})

it('never degrades Codec2 into a file on an old Reticulum module, including retry', async () => {
  const rns = useReticulumStore()
  await rns.start()
  expect(rns.codec2).toBe(false)
  const chat = useMeshChatStore()
  const id = await chat.ensureLxmfDialog(SELF, BOB, 'Bob')
  await chat.sendAttachments(id, [
    {
      kind: 'audio',
      name: 'voice-2400.c2',
      mime: 'audio/x-codec2;rate=2400',
      data: new Uint8Array(6),
    },
  ])
  const message = chat.messages[id]![0]!
  await vi.waitFor(() => expect(message.error).toBe('not_supported'))
  expect(await chat.retry(id, message.id)).toBe(true)
  await vi.waitFor(() => expect(message.status).toBe('failed'))
  expect(h.rns.send).not.toHaveBeenCalled()
})

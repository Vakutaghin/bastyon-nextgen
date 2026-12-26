import { BOB, SELF, h } from './reticulum-fixture'
import { appToast } from '@/services/toast/app-toast'
import { t } from '@/i18n'
import { afterEach, expect, it, vi } from 'vitest'
import { db } from '@/db/database'
import { notifyMessage } from '@/composables/use-browser-notifications'
import { useMeshChatStore } from './mesh-chat-store'

const radio = {
  kind: 'direct' as const,
  peerPrefix: BOB.slice(0, 12),
  peerKey: BOB,
  room: false,
  peerName: 'Bob',
  authorPrefix: null,
  senderName: 'Bob',
  senderTimestamp: 12,
  text: 'Radio test message',
  hops: 1,
  snr: null,
}
const packet = {
  kind: 'message' as const,
  id: 'ab'.repeat(32),
  receipt: 'cd'.repeat(32),
  method: 'propagated',
  from: BOB,
  title: '',
  content: 'Delivery test',
  timestamp: 42,
  signed: true,
}
const quota = new DOMException('full', 'QuotaExceededError')
const copies = () => Object.keys(localStorage).filter((k) => k.startsWith('BST_MESH_INBOX_'))

afterEach(() => {
  useMeshChatStore().reset()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('recovers a failed radio write on restart without a retransmission', async () => {
  const chat = useMeshChatStore()
  vi.spyOn(db.meshMessages, 'add').mockRejectedValueOnce(quota)
  await chat.receive(radio, SELF)
  const id = chat.dialogs[0]!.id
  expect(await db.meshMessages.count()).toBe(0)
  chat.reset()
  await chat.openDialog(id, { routed: true })
  expect(chat.messages[id]?.map((m) => m.text)).toEqual([radio.text])
  expect(await db.meshMessages.count()).toBe(1)
  expect(chat.dialogs[0]).toMatchObject({ unread: 1, lastText: radio.text })
  expect(notifyMessage).toHaveBeenCalledTimes(1)
  expect(copies()).toHaveLength(0)
})

it('does not confirm a constraint conflict with a different owner', async () => {
  const chat = useMeshChatStore()
  await chat.receiveLxmf(packet, SELF, 'Bob')
  const row = (await db.meshMessages.toArray())[0]!
  await db.meshMessages.update(row.id, { account: 'PSecondAccount' })
  chat.reset()
  h.rns.stored.mockClear()
  await chat.receiveLxmf(packet, SELF, 'Bob')
  expect(h.rns.stored).not.toHaveBeenCalled()
})

it('keeps a sealed packet across an account switch and a damaged neighbor', async () => {
  const chat = useMeshChatStore()
  const owner = h.auth.address
  const add = vi.spyOn(db.meshMessages, 'add').mockRejectedValue(quota)
  await chat.receive(radio, SELF)
  await chat.receive({ ...radio, text: 'Another test' }, SELF)
  expect(copies()).toHaveLength(2)
  const [bad, good] = copies()
  for (const k of copies()) {
    expect(k + localStorage.getItem(k)).not.toContain(radio.text)
    expect(k + localStorage.getItem(k)).not.toContain(BOB.slice(0, 12))
  }
  localStorage.setItem(bad!, localStorage.getItem(good!)!)
  add.mockRestore()
  h.auth.address = 'PSecondAccount'
  await chat.ensureLoaded()
  expect(chat.dialogs).toHaveLength(0)
  expect(await db.meshMessages.count()).toBe(0)
  h.auth.address = owner
  h.auth.keyPair.privateKey = new Uint8Array(32).fill(3)
  await chat.ensureLoaded()
  expect(await db.meshMessages.count()).toBe(0)
  expect(copies()).toHaveLength(2)
  chat.reset()
  h.auth.keyPair.privateKey = new Uint8Array(32).fill(1)
  await chat.ensureLoaded()
  expect((await db.meshMessages.toArray()).map((m) => m.text)).toEqual(['Another test'])
  expect(copies()).toEqual([bad])
  await chat.purgeAccount(owner!)
  expect(copies()).toHaveLength(0)
})

it('keeps only one unread and one alert if interrupted after commit before temporary cleanup', async () => {
  const chat = useMeshChatStore()
  const remove = localStorage.removeItem.bind(localStorage)
  const spy = vi.spyOn(localStorage, 'removeItem').mockImplementation(function (this: Storage, k) {
    if (k.startsWith('BST_MESH_INBOX_')) throw quota
    remove.call(this, k)
  })
  await chat.receive(radio, SELF)
  expect(copies()).toHaveLength(1)
  spy.mockRestore()
  chat.reset()
  await chat.ensureLoaded()
  await chat.receive(radio, SELF)
  expect(chat.dialogs[0]?.unread).toBe(1)
  expect(await db.meshMessages.count()).toBe(1)
  expect(notifyMessage).toHaveBeenCalledTimes(1)
  expect(copies()).toHaveLength(0)
})

it.each(['logout', 'delete'] as const)(
  'clears failed writes and cancels retries on %s',
  async (action) => {
    const chat = useMeshChatStore()
    const add = vi.spyOn(db.meshMessages, 'add').mockRejectedValue(quota)
    await chat.receive(radio, SELF)
    expect(copies()).toHaveLength(1)
    if (action === 'logout') chat.reset({ purge: true })
    else await chat.deleteDialog(chat.dialogs[0]!.id)
    expect(copies()).toHaveLength(0)
    add.mockRestore()
    chat.reset()
    await chat.ensureLoaded()
    expect(await db.meshMessages.count()).toBe(0)
    expect(notifyMessage).not.toHaveBeenCalled()
  }
)

it('warns when both stores are full, upgrades to a sealed copy and retries every 15 seconds', async () => {
  const chat = useMeshChatStore()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const add = vi
    .spyOn(db.meshMessages, 'add')
    .mockRejectedValueOnce(quota)
    .mockRejectedValueOnce(quota)
  const deny = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw quota
  })
  const warn = vi.spyOn(appToast, 'error')
  const closed = vi.spyOn(appToast, 'close')
  await chat.receive(radio, SELF)
  expect(warn).toHaveBeenCalledWith(
    expect.objectContaining({ message: t('mesh.chat.storageRisk'), duration: 0 })
  )
  expect(copies()).toHaveLength(0)
  deny.mockRestore()
  await vi.advanceTimersByTimeAsync(14999)
  expect(add).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(2))
  expect(add).toHaveBeenCalledTimes(2)
  expect(copies()).toHaveLength(1)
  expect(warn).toHaveBeenLastCalledWith(
    expect.objectContaining({ message: t('mesh.chat.storagePending') })
  )
  await vi.advanceTimersByTimeAsync(15000)
  await vi.waitFor(() => expect(closed).toHaveBeenCalledWith('mesh-storage'))
  expect(add).toHaveBeenCalledTimes(3)
  expect(copies()).toHaveLength(0)
  expect(await db.meshMessages.count()).toBe(1)
  expect(notifyMessage).toHaveBeenCalledTimes(1)
  chat.reset()
  await chat.ensureLoaded()
  expect(chat.dialogs[0]?.unread).toBe(1)
})

it('does not evict earlier packets when the temporary budget is exhausted', async () => {
  const chat = useMeshChatStore()
  localStorage.setItem('BST_MESH_INBOX_POther:copy', 'x'.repeat(256 * 1024))
  vi.spyOn(db.meshMessages, 'add').mockRejectedValueOnce(quota)
  const warn = vi.spyOn(appToast, 'error')
  await chat.receive(radio, SELF)
  expect(copies()).toEqual(['BST_MESH_INBOX_POther:copy'])
  expect(warn).toHaveBeenCalledWith(
    expect.objectContaining({ message: t('mesh.chat.storageRisk') })
  )
})

it('replays LXMF across restarts before a commit and while confirmation is pending', async () => {
  const chat = useMeshChatStore()
  vi.spyOn(db.meshMessages, 'add').mockRejectedValueOnce(quota)
  await chat.receiveLxmf(packet, SELF, 'Bob')
  expect(h.rns.stored).not.toHaveBeenCalled()
  expect(await db.meshMessages.count()).toBe(0)
  chat.reset()
  h.rns.stored.mockImplementationOnce(() => new Promise<void>(() => {}))
  await chat.receiveLxmf(packet, SELF, 'Bob')
  expect(h.rns.stored).toHaveBeenCalledWith(packet.receipt)
  chat.reset()
  await chat.receiveLxmf(packet, SELF, 'Bob')
  expect(h.rns.stored).toHaveBeenCalledTimes(2)
  expect(chat.dialogs[0]).toMatchObject({ unread: 1, lastText: packet.content })
  expect(await db.meshMessages.count()).toBe(1)
  expect(notifyMessage).toHaveBeenCalledTimes(1)
  expect(copies()).toHaveLength(0)
})

it('does not acknowledge a replay from memory alone after the local row was removed', async () => {
  const chat = useMeshChatStore()
  await chat.receiveLxmf(packet, SELF, 'Bob')
  await db.meshMessages.clear()
  await chat.receiveLxmf(packet, SELF, 'Bob')
  expect(h.rns.stored).toHaveBeenCalledTimes(1)
  expect(notifyMessage).toHaveBeenCalledTimes(1)
})

it('rolls back the message if the dialog update fails and retries the transaction', async () => {
  const chat = useMeshChatStore()
  vi.spyOn(db.meshDialogs, 'put').mockRejectedValueOnce(quota)
  await chat.receiveLxmf(packet, SELF, 'Bob')
  expect(h.rns.stored).not.toHaveBeenCalled()
  expect(await db.meshMessages.count()).toBe(0)
  await chat.receiveLxmf(packet, SELF, 'Bob')
  expect(h.rns.stored).toHaveBeenCalledTimes(1)
  expect(await db.meshMessages.count()).toBe(1)
  expect(notifyMessage).toHaveBeenCalledTimes(1)
})

it.each([false, true])(
  'removes only the selected packet and suppresses replays after restart, room=%s',
  async (room) => {
    const chat = useMeshChatStore()
    const msg = { ...radio, room }
    await chat.receive(msg, SELF)
    await chat.receive({ ...msg, senderTimestamp: 13 }, SELF)
    const id = chat.dialogs[0]!.id
    await chat.openDialog(id)
    const selected = chat.messages[id]![1]!
    await chat.deleteMessage(id, selected.id)
    const receipt = await db.meshMessages.get(selected.id)
    expect(receipt?.locallyDeleted).toBe(true)
    expect(JSON.stringify(receipt)).not.toContain(radio.text)
    chat.reset()
    await chat.receive({ ...msg, senderTimestamp: 13 }, SELF)
    await chat.openDialog(id)
    expect(chat.messages[id]?.map((m) => m.senderTs)).toEqual([12])
    expect(await chat.exportMessages(id)).toHaveLength(1)
    expect(chat.dialogs[0]?.lastText).toContain(radio.text)
  }
)

it('removes LXMF attachments with their packet and acknowledges a replay without restoring text', async () => {
  const chat = useMeshChatStore()
  const msg = {
    ...packet,
    attachments: [{ kind: 'file' as const, name: 'example.txt', mime: 'text/plain', data: 'YQ==' }],
  }
  await chat.receiveLxmf(msg, SELF, 'Bob')
  const id = chat.dialogs[0]!.id
  await chat.openDialog(id)
  const row = chat.messages[id]![0]!
  await chat.deleteMessage(id, row.id + '#0')
  expect(chat.messengerMessages(id)).toEqual([])
  const receipt = await db.meshMessages.get(row.id)
  expect(receipt?.attachments).toBeUndefined()
  expect(receipt?.text).toBe('')
  chat.reset()
  h.rns.stored.mockClear()
  await chat.receiveLxmf(msg, SELF, 'Bob')
  await chat.openDialog(id)
  expect(h.rns.stored).toHaveBeenCalledWith(packet.receipt)
  expect(chat.dialogs[0]).toMatchObject({ unread: 0, lastText: '', lastTs: 0 })
  expect(chat.messengerMessages(id)).toEqual([])
})

it('preserves newer unread packets when removing an earlier message', async () => {
  const chat = useMeshChatStore()
  await chat.receive(radio, SELF)
  const id = chat.dialogs[0]!.id
  await chat.openDialog(id)
  const earlier = chat.messages[id]![0]!
  vi.spyOn(Date, 'now').mockReturnValue(earlier.ts + 100)
  await chat.receive({ ...radio, senderTimestamp: 13, text: 'new packet' }, SELF)
  expect(chat.dialogs[0]?.unread).toBe(1)
  await chat.deleteMessage(id, earlier.id)
  expect(chat.dialogs[0]).toMatchObject({ unread: 1, lastText: 'new packet' })
  await chat.deleteMessage(id, chat.messages[id]![0]!.id)
  expect(chat.dialogs[0]?.unread).toBe(0)
})

it('keeps local history if deletion fails or the account changes', async () => {
  const chat = useMeshChatStore()
  await chat.receive(radio, SELF)
  const id = chat.dialogs[0]!.id
  await chat.openDialog(id)
  const row = chat.messages[id]![0]!
  vi.spyOn(db.meshDialogs, 'update').mockRejectedValueOnce(quota)
  await expect(chat.deleteMessage(id, row.id)).rejects.toBeTruthy()
  expect(chat.messengerMessages(id)).toHaveLength(1)
  h.auth.address = 'PSecondAccount'
  await expect(chat.deleteMessage(id, row.id)).rejects.toBeTruthy()
  expect((await db.meshMessages.get(row.id))?.text).toBe(radio.text)
})

it('does not restore a temporary radio copy after deletion', async () => {
  const chat = useMeshChatStore()
  vi.spyOn(db.meshMessages, 'add').mockRejectedValueOnce(quota)
  await chat.receive(radio, SELF)
  const id = chat.dialogs[0]!.id
  await chat.openDialog(id)
  const slot = copies()[0]!
  const old = localStorage.getItem(slot)!
  await chat.deleteMessage(id, chat.messages[id]![0]!.id)
  expect(copies()).toHaveLength(0)
  chat.reset()
  localStorage.setItem(slot, old)
  await chat.openDialog(id)
  expect(chat.messages[id]).toEqual([])
  expect(copies()).toHaveLength(0)
})

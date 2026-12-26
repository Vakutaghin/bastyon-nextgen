// Install fake IndexedDB before importing Dexie or the stores.
import { h, SELF, BOB, trackIncoming } from './reticulum-fixture'
import { useReticulumStore } from './reticulum-store'
import { meshAPI } from '@/db/apis/mesh-api'
import { expect, it, vi } from 'vitest'
import { db } from '@/db/database'
import { appToast } from '@/services/toast/app-toast'
import { useMeshChatStore } from './mesh-chat-store'

it('keeps one durable copy and retries only the receipt on replay after a lost reply', async () => {
  const chat = useMeshChatStore()
  const packet = {
    kind: 'message' as const,
    id: 'ab'.repeat(32),
    receipt: 'cd'.repeat(32),
    method: 'propagated',
    from: BOB,
    title: '',
    content: 'Test',
    timestamp: 42,
    signed: true,
  }
  const notice = vi.spyOn(appToast, 'error').mockImplementation(() => {})
  try {
    h.rns.stored
      .mockRejectedValueOnce(new Error('mesh_module_stopped'))
      .mockRejectedValueOnce(new Error('rns_update_required'))
      .mockRejectedValueOnce(new Error('rns_update_required'))
    for (let i = 0; i < 4; i++) {
      await chat.receiveLxmf(packet, SELF, 'Bob')
      expect(await db.meshMessages.count()).toBe(1)
      expect(chat.dialogs[0]?.unread).toBe(1)
      expect(h.rns.stored).toHaveBeenNthCalledWith(i + 1, packet.receipt)
    }
    expect(notice).toHaveBeenCalledTimes(1)
  } finally {
    notice.mockRestore()
    chat.reset()
  }
})

it('saves a late write locally but only confirms a replay from the new node session', async () => {
  const rns = useReticulumStore()
  const chat = useMeshChatStore()
  const packet = {
    kind: 'message',
    id: 'ac'.repeat(32),
    receipt: 'ca'.repeat(32),
    method: 'propagated',
    from: BOB,
    title: '',
    content: 'test replay',
    timestamp: 123,
    signed: true,
  }
  let resume!: () => void
  const gate = new Promise<void>((resolve) => {
    resume = resolve
  })
  const insert = meshAPI.addMessage.bind(meshAPI)
  const writing = vi.spyOn(meshAPI, 'addMessage').mockImplementationOnce(async (...args) => {
    await gate
    return insert(...args)
  })
  try {
    await rns.start()
    const old = h.rns.onEvent!
    const saved = trackIncoming()
    old(packet)
    await vi.waitFor(() => expect(writing).toHaveBeenCalledOnce())
    await rns.relinquish()
    await rns.start()
    resume()
    await saved()
    expect(await db.meshMessages.count()).toBe(1)
    expect(h.rns.stored).not.toHaveBeenCalled()
    const replayed = trackIncoming()
    old(packet)
    h.rns.onEvent!(packet)
    await replayed()
    expect(h.rns.stored).toHaveBeenCalledExactlyOnceWith(packet.receipt)
    expect(await db.meshMessages.count()).toBe(1)
    expect(chat.dialogs[0]?.unread).toBe(1)
  } finally {
    resume()
    writing.mockRestore()
    await rns.stop()
    chat.reset()
  }
})

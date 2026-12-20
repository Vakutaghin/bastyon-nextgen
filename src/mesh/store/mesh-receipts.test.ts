import { h, SELF, BOB } from './reticulum-fixture'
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

import Dexie from 'dexie'
import { db } from '../database'
import type { MeshDialogRecord } from '../types'
import { unverifiedId } from '@/mesh/reticulum/signature'

// Old builds persisted no signature result. Keep the messages, including media,
// out of routes even when a binding arrives after the migration.
export async function readMeshDialogs(account: string): Promise<MeshDialogRecord[]> {
  const read = () => db.meshDialogs.where('account').equals(account).toArray()
  const legacy = (d: MeshDialogRecord) =>
    !d.unverified &&
    d.kind === 'direct' &&
    ((d.network === 'lxmf' && !d.lxmfChecked) || (d.network === 'meshtastic' && !d.pkiChecked))
  const list = await read()
  if (!list.some(legacy)) return list
  return db.transaction('rw', db.meshDialogs, db.meshMessages, async () => {
    for (const dialog of (await read()).filter(legacy)) {
      const base = dialog.id.replace(account + '|', '')
      const id = unverifiedId(base)
      const storedId = dialog.id.replace(base, id)
      const radio = dialog.network === 'meshtastic'
      const history = () =>
        db.meshMessages
          .where('[dialogId+ts]')
          .between([base, Dexie.minKey], [base, Dexie.maxKey])
          .filter((m) => !m.locallyDeleted && m.account === account)
      const separate: MeshDialogRecord = {
        ...dialog,
        id: storedId,
        pkiChecked: true,
        name: dialog.peerKey?.slice(0, 8) || 'LXMF',
        lxmfChecked: true,
        unverified: true,
        lastTs: 0,
        lastMine: false,
        lastText: '',
      }
      const moved = await history()
        .filter((m) => !m.mine && (radio ? !m.pki : m.lxmfSignature !== 'verified'))
        .modify((m) => {
          m.dialogId = id
          m.dedupKey = m.dedupKey.replace(base, id)
          if (!radio) m.lxmfSignature = 'unknown'
          else delete m.reactionTo
          m.senderName = null
          if (m.ts >= separate.lastTs) {
            separate.lastTs = m.ts
            separate.lastText = m.text || m.attachments?.[0]?.name || ''
          }
        })
      if (moved) {
        separate.unread = Math.min(moved, dialog.unread)
        await db.meshDialogs.add(separate)
        const last = await history().last()
        dialog.unread -= separate.unread
        dialog.lastTs = last?.ts ?? 0
        dialog.lastMine = last?.mine ?? false
        dialog.lastText = last?.text || last?.attachments?.[0]?.name || ''
      }
      if (radio) dialog.pkiChecked = true
      else dialog.lxmfChecked = true
      await db.meshDialogs.put(dialog)
    }
    return read()
  })
}

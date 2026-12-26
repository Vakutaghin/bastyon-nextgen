import { toRaw } from 'vue'
import { useAuthStore } from '@/blockchain'
import { meshAPI } from '@/db/apis/mesh-api'
import type { MeshDialogRecord, MeshMessageRecord } from '@/db/types'
import type { meshReceipts } from './mesh-receipts'
import { forgetMeshMedia } from './messenger-mapping'
import { dismissIncoming } from './mesh-receive'

export function localRemoval(
  messages: Record<string, MeshMessageRecord[]>,
  find: (id: string) => MeshDialogRecord | undefined,
  receipts: ReturnType<typeof meshReceipts>,
  recentKeys: Set<string>
) {
  return async function deleteMessage(id: string, messageId: string): Promise<void> {
    const d = find(id)
    const list = messages[id]
    const record = list?.find((m) => m.id === messageId.replace(/#\d+$/, ''))
    const current = () =>
      find(id) === d && d?.account === useAuthStore().address && list === messages[id]
    if (!d || !record || !list || !current()) throw new Error('Unknown mesh message')
    // Flush a temporary radio copy before deleting. If storage is unavailable
    // keep both the message and its pending receipt, so the user can retry.
    if (receipts.has(record.dedupKey)) await receipts.repeat(d, record.dedupKey)
    if (!current() || receipts.has(record.dedupKey)) throw new Error('Mesh write pending')
    const preview = await meshAPI.deleteMessage(toRaw(d), toRaw(record))
    if (!current()) return
    const index = list.indexOf(record)
    if (index !== -1) list.splice(index, 1)
    forgetMeshMedia(record.id)
    if (!record.mine) dismissIncoming(record.id)
    recentKeys.delete(record.dedupKey)
    if (d.lastTs <= Math.max(record.ts, preview.lastTs)) Object.assign(d, preview)
  }
}

import { recoverInterrupted } from './mesh-delivery'
import { reactive } from 'vue'
import { meshAPI, MESH_HISTORY_LIMIT } from '@/db/apis/mesh-api'
import type { MeshDialogRecord, MeshMessageRecord } from '@/db/types'
import type { meshReceipts } from './mesh-receipts'

export interface HistoryRange {
  since?: number
  until?: number
  check?: () => void
}

export async function exportHistory(
  d: MeshDialogRecord,
  receipts: ReturnType<typeof meshReceipts>,
  range: HistoryRange,
  active: () => boolean
) {
  const checkOwner = () => {
    if (!active()) throw new Error('Mesh account changed')
  }
  const rows = await readHistory(d, receipts, {
    ...range,
    check: () => {
      range.check?.()
      checkOwner()
    },
  })
  checkOwner()
  return rows
}

export async function readHistory(
  d: MeshDialogRecord,
  receipts: ReturnType<typeof meshReceipts>,
  range?: HistoryRange
) {
  const list = range
    ? await meshAPI.exportRange(d.account, d.id, range.since, range.until, range.check)
    : await meshAPI.messages(d.account, d.id)
  return receipts
    .append(d.id, list)
    .filter(
      (m) =>
        m.account === d.account &&
        m.ts >= (range?.since ?? 0) &&
        m.ts < (range?.until ?? Infinity) &&
        trusted(d, m)
    )
}
function trusted(d: MeshDialogRecord, m: MeshMessageRecord) {
  return (
    d.unverified ||
    m.mine ||
    (d.network === 'lxmf'
      ? m.lxmfSignature === 'verified'
      : d.network !== 'meshtastic' || d.kind !== 'direct' || m.pki === true)
  )
}

export function historyPages(
  find: (id: string) => MeshDialogRecord | undefined,
  messages: Record<string, MeshMessageRecord[]>
) {
  const exhausted = reactive(new Set<string>())
  const loading = new Set<string>()
  function hasOlder(id: string) {
    return (messages[id]?.length ?? 0) >= MESH_HISTORY_LIMIT && !exhausted.has(id)
  }
  async function loadOlder(id: string) {
    const dialog = find(id)
    const list = messages[id]
    if (!dialog || !list?.[0] || !hasOlder(id) || loading.has(id)) return
    loading.add(id)
    try {
      const page = await meshAPI.messages(dialog.account, id, MESH_HISTORY_LIMIT, list[0])
      if (find(id) !== dialog || messages[id] !== list) return
      if (page.length < MESH_HISTORY_LIMIT) exhausted.add(id)
      const older = page.filter((m) => trusted(dialog, m))
      recoverInterrupted(dialog, older)
      list.unshift(...older)
    } finally {
      loading.delete(id)
    }
  }
  return { hasOlder, loadOlder, exhausted }
}

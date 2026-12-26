import Dexie from 'dexie'

interface Record {
  owner: string
  digest: string
  data: ArrayBuffer
}
const db = new Dexie('bastyon-mesh-regions')
db.version(1).stores({ regions: 'owner' })
const table = db.table<Record, string>('regions')
export function removeRegion(owner: string) {
  return table.delete(owner)
}
export function readRegion(owner: string) {
  return table.get(owner)
}
export async function replaceRegion(record: Record, signal: AbortSignal) {
  signal.throwIfAborted()
  await db.transaction('rw', table, async (tx) => {
    const abort = () => tx.abort()
    signal.addEventListener('abort', abort, { once: true })
    tx.on('complete', () => signal.removeEventListener('abort', abort))
    tx.on('abort', () => signal.removeEventListener('abort', abort))
    signal.throwIfAborted()
    await table.put(record)
    signal.throwIfAborted()
  })
}

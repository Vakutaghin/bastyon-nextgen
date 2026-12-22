import { embedded } from '../runtime/context'

export const network = 'mainnet'
const prefix = 'barteron:v1:' + network + ':'
const memory = new Map<string, string>()
const listeners = new Set<(key: string | null) => void>()

export function clearVisitStorage() {
  memory.clear()
}

export const userKey = (id: string, address?: string | null): string =>
  prefix + (address || 'guest') + ':' + id

// The site and the installed app can read their own earlier formats. Bastyon
// must never probe its own origin for bare names like "profile" or "location".
function legacy(key: string) {
  if (embedded.fetch || !key.startsWith(prefix)) return
  const [owner, id, ...rest] = key.slice(prefix.length).split(':')
  if (!owner || !id || rest.length || !/^[a-zA-Z0-9]+$/.test(owner)) return
  return { id, owner, name: owner === 'guest' ? id : owner + '_' + id }
}

function compatible(id: string, value: unknown, owner: string) {
  if (
    ['like', 'viewed', 'search_history', 'deals', 'notify_connected', 'autorenew_off'].includes(id)
  )
    return Array.isArray(value)
  if (['theme', 'locale', 'currency'].includes(id)) return typeof value === 'string'
  if (id === 'pkoin_only') return typeof value === 'boolean'
  if (id === 'autorenew_snooze') return typeof value === 'number'
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const draft = /^offer_draft(?:_([a-f0-9]{64}))?$/i.exec(id)
  if (draft) {
    const data = value as Record<string, unknown>
    return (
      data.v === 1 &&
      (data.hash ?? null) === (draft[1] ?? null) &&
      (data.owner === undefined || data.owner === owner) &&
      (data.network === undefined || data.network === network)
    )
  }
  return ['offer', 'location', 'safeDeal', 'profile'].includes(id)
}

function commit(key: string, json: string) {
  localStorage.setItem(key, json)
  if (localStorage.getItem(key) !== json) throw new Error('storage')
  memory.delete(key)
}

// Copy on first use. A completed migration must never resurrect a deleted draft.
// The old key is retained for the rollback window, even if storage is full.
function restore(key: string) {
  const old = legacy(key)
  if (!old || localStorage.getItem('migrated:' + key)) return null
  const raw = localStorage.getItem(old.name)
  if (!raw || !compatible(old.id, JSON.parse(raw), old.owner)) return null
  try {
    commit(key, raw)
    commit('migrated:' + key, '1')
  } catch {
    // A read still works when the device refuses the copy.
  }
  return raw
}

export function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = memory.get(key) ?? localStorage.getItem(key) ?? restore(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

export function writeStored(key: string, value: unknown): boolean {
  const json = JSON.stringify(value)
  try {
    commit(key, json)
    return true
  } catch {
    memory.set(key, json)
    return false
  }
}

export function removeStored(key: string): void {
  memory.delete(key)
  try {
    const old = legacy(key)
    if (old && localStorage.getItem(old.name) !== null) commit('migrated:' + key, '1')
    localStorage.removeItem(key)
  } catch {
    // Never erase the old data as a workaround for a failed migration.
  }
}

export function storedKeys(start: string): string[] {
  const keys = new Set([...memory.keys()].filter((key) => key.startsWith(start)))
  try {
    const old = legacy(start)
    // Snapshot before migrating anything, including in WebView storage proxies.
    const names = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
    for (const key of names) {
      if (!key) continue
      if (key.startsWith(start)) keys.add(key)
      if (old && key.startsWith(old.name)) {
        const target = start + key.slice(old.name.length)
        if (readStored(target, null) !== null) keys.add(target)
      }
    }
  } catch {
    // Only the current visit is available.
  }
  return [...keys]
}

export function storageKeepsAll(): boolean {
  if (memory.size) return false
  try {
    const probe = 'barteron.probe'
    commit(probe, '1')
    localStorage.removeItem(probe)
    return true
  } catch {
    return false
  }
}

// Import reads the latest values, including updates from other tabs. It must
// never claim success based on the in-memory fallback.
export function importValues(values: Map<string, unknown>) {
  for (const [key, value] of values) {
    commit(key, JSON.stringify(value))
    for (const listener of listeners) listener(key)
  }
}

export function onStorageChange(key: () => string, changed: () => void): () => void {
  const notify = (name: string | null) => {
    if (name !== null && name !== key()) return
    changed()
  }
  const listener = (event: StorageEvent) => {
    if (event.key === null) memory.clear()
    else if (!event.key.includes('offer_draft')) memory.delete(event.key)
    notify(event.key)
  }
  listeners.add(notify)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(notify)
    window.removeEventListener('storage', listener)
  }
}

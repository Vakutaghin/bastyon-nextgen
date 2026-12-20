import { sha256 } from '@noble/hashes/sha2'
import { useAuthStore } from '@/blockchain'
import { MESH_INBOX_PREFIX } from '@/blockchain/constants/storage'
import type { MeshDialogRecord, MeshMessageRecord } from '@/db/types'
import { deriveArchiveKey, openJson, sealJson } from '@/features/messenger/lib/archive-crypto'
import { fromBase64, toBase64, toHex, utf8 } from '../bytes'
import { accountKeyBytes } from '../reticulum/identity'

// A separate item per packet avoids replacing another tab's queue. Never
// evict an unsaved packet to make room for a new one.
const MAX_ITEMS = 128
const MAX_CHARS = 256 * 1024
type Copy = { dialog: MeshDialogRecord; record: MeshMessageRecord }

function prefix(owner: string, id?: string) {
  return MESH_INBOX_PREFIX + owner + ':' + (id ? toHex(sha256(utf8(id))) + ':' : '')
}
function slot({ dialog, record }: Copy) {
  // Neither the dialog id nor the dedup key (which may contain text) goes in clear.
  return prefix(dialog.account, dialog.id) + toHex(sha256(utf8(record.id)))
}
function keyFor(owner: string) {
  const auth = useAuthStore()
  const raw = accountKeyBytes(auth.keyPair?.privateKey)
  if (!raw || owner !== auth.address) return null
  return deriveArchiveKey(raw, 'mesh-inbox-v1:' + owner)
}
function slots(start: string) {
  return Object.keys(localStorage).filter((k) => k.startsWith(start))
}

export async function stageRadio(copy: Copy, current: () => boolean) {
  try {
    const key = await keyFor(copy.dialog.account)
    if (!key || !current()) return
    const sealed = await sealJson(key, copy)
    if (!current()) return
    const name = slot(copy)
    const value = toBase64(sealed.iv) + '.' + toBase64(sealed.data)
    const keys = slots(MESH_INBOX_PREFIX)
    if (keys.length >= MAX_ITEMS) return
    let size = name.length + value.length
    for (const k of keys) {
      size += k.length + (localStorage.getItem(k)?.length ?? 0)
    }
    if (size > MAX_CHARS) return
    localStorage.setItem(name, value)
    if (localStorage.getItem(name) === value) return name
  } catch {
    // The primary transaction may still succeed, even without WebCrypto or storage.
  }
}

export async function loadRadio(owner: string) {
  const copies: (Copy & { slot: string })[] = []
  let unreadable = false
  try {
    const keys = slots(prefix(owner))
    if (keys.length) {
      const key = await keyFor(owner)
      if (!key) return { copies, unreadable: true }
      for (const name of keys) {
        const value = localStorage.getItem(name)
        if (!value) continue
        try {
          const [iv, data] = value.split('.')
          if (!iv || !data || value.length > MAX_CHARS) throw new Error()
          const copy = await openJson<Copy>(key, { iv: fromBase64(iv), data: fromBase64(data) })
          if (
            !copy ||
            copy.dialog.account !== owner ||
            copy.record.account !== owner ||
            copy.dialog.network === 'lxmf' ||
            copy.record.mine ||
            copy.record.dialogId !== copy.dialog.id ||
            slot(copy) !== name
          )
            throw new Error()
          copies.push({ ...copy, slot: name })
        } catch {
          // Leave unreadable data intact and recover other packets independently.
          unreadable = true
        }
      }
    }
  } catch {
    unreadable = true
  }
  copies.sort((a, b) => a.record.ts - b.record.ts)
  return { copies, unreadable }
}

export function discardRadio(name: string) {
  try {
    localStorage.removeItem(name)
  } catch {
    // Replay after a committed transaction is idempotent.
  }
}
export function purgeRadio(owner: string, id?: string) {
  try {
    slots(prefix(owner, id)).forEach(discardRadio)
  } catch {
    // localStorage disabled
  }
}

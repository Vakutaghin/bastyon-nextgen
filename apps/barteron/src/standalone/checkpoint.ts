import { bytesToHex, hexToBytes } from '@noble/hashes/utils'
import { sha256 } from '@noble/hashes/sha2'
import type { CheckpointKey } from '@nextgen/pocketnet/account/session'
import type { Pending } from '@nextgen/pocketnet/registration'

const slot = (identity: CheckpointKey) => 'registration:' + bytesToHex(sha256(identity.publicKey))

// Never serialize a login here, only the progress and (if already signed)
// the exact transaction to retry. Discard and confirmation remove the record.
export async function readCheckpoint(identity: CheckpointKey): Promise<Pending | undefined> {
  const entry = localStorage.getItem(slot(identity))
  if (!entry) return
  const bytes = Uint8Array.from(hexToBytes(entry))
  const decoded = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(0, 12) },
    await identity.registrationKey(),
    bytes.subarray(12)
  )
  return JSON.parse(new TextDecoder().decode(decoded))
}

export async function checkpoint(identity: CheckpointKey, state?: Pending) {
  const id = slot(identity)
  if (!state) {
    localStorage.removeItem(id)
    return
  }
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await identity.registrationKey(),
    new TextEncoder().encode(JSON.stringify(state))
  )
  localStorage.setItem(id, bytesToHex(iv) + bytesToHex(new Uint8Array(data)))
}

import type { MeshDialogRecord } from '@/db/types'
import { nodeNumOf } from '../ids'
import { useMeshRoutesStore } from './mesh-routes-store'
import { useMeshtasticConnectionStore } from './meshtastic-connection-store'

export function bindingKey(d: MeshDialogRecord): string | undefined {
  if (d.network !== 'meshtastic' || !d.peerKey) return
  const routes = useMeshRoutesStore()
  const contact = routes.contactForDest(d.peerKey, 'meshtastic')
  return routes.routeFor(contact, 'meshtastic')?.binding.key.toLowerCase()
}

function radioKey(d: MeshDialogRecord): string | undefined {
  const num = nodeNumOf(d.peerKey ?? '')
  const conn = useMeshtasticConnectionStore()
  if (num === null || d.selfKey !== conn.selfKey) return
  return conn.session?.node(num)?.user?.publicKey?.toLowerCase()
}

// Never replace a pin from NodeInfo. A signed address takes precedence,
// including when it arrived after the first contact.
export function observePeer(d: MeshDialogRecord, observed?: string | null): boolean {
  const old = d.peerPublicKey
  const pending = d.pendingPublicKey
  const seen = observed?.toLowerCase()
  const bound = bindingKey(d)
  const expected = bound || old || seen
  if (!expected) return false
  d.peerPublicKey = expected
  if (old && old !== expected) d.pendingPublicKey = old
  if (seen && seen !== expected) d.pendingPublicKey = seen
  return old !== expected || pending !== d.pendingPublicKey
}

export function peerBlocked(d: MeshDialogRecord): boolean {
  if (d.network !== 'meshtastic' || d.kind !== 'direct') return false
  const expected = bindingKey(d) || d.peerPublicKey
  const current = radioKey(d)
  return (
    !!d.pendingPublicKey ||
    !!(expected && ((current && current !== expected) || d.peerPublicKey !== expected))
  )
}

export async function resolvePeer(
  d: MeshDialogRecord,
  candidate: string,
  keepSaved: boolean
): Promise<boolean> {
  const conn = useMeshtasticConnectionStore()
  const session = conn.session
  const num = nodeNumOf(d.peerKey ?? '')
  if (
    !session ||
    d.selfKey !== conn.selfKey ||
    num === null ||
    !candidate ||
    d.pendingPublicKey !== candidate
  )
    return false
  const bound = bindingKey(d)
  const key = bound || (keepSaved ? d.peerPublicKey : candidate)
  if (!key) return false
  // Never install a key supplied by an unverified message. The radio must
  // already report it, or we must restore the saved or signed key.
  if ((bound || keepSaved) && radioKey(d) !== key) {
    try {
      await session.addContact(num, { publicKey: key, longName: d.name })
    } catch {
      return false
    }
  }
  if (
    session !== conn.session ||
    bindingKey(d) !== bound ||
    d.pendingPublicKey !== candidate ||
    radioKey(d) !== key
  )
    return false
  d.peerPublicKey = key
  delete d.pendingPublicKey
  return true
}

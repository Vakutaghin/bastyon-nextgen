import { ref } from 'vue'
import {
  signRevocation,
  verifyRevocation,
  verifyWithdrawalAck,
  type AccountKeys,
  type MeshBinding,
  type MeshNet,
  type MeshRevocation,
  type MeshWithdrawalAck,
} from '../binding'

type Change = { contact: string; net: MeshNet; ts: number } & (
  | { kind: 'forgotten' }
  | { kind: 'shared'; dest: string }
  | { kind: 'received' | 'pending' | 'sent'; proof: MeshRevocation }
  | { kind: 'confirmed' | 'acknowledged'; proof: MeshRevocation; ack: MeshWithdrawalAck }
)

// At equal timestamps a withdrawal beats sharing, and an acknowledgement
// beats a replay of the withdrawal, independent of Matrix pagination order.
const rank = {
  shared: 0,
  forgotten: 0,
  pending: 1,
  received: 1,
  sent: 2,
  confirmed: 3,
  acknowledged: 3,
}
export const incomingChange = (kind: Change['kind']) =>
  kind === 'received' || kind === 'forgotten' || kind === 'acknowledged'

export function routeChanges() {
  const entries = ref<Change[]>([])
  function find(contact: string, net: MeshNet, received: boolean) {
    return entries.value.find(
      (c) => c.contact === contact && c.net === net && incomingChange(c.kind) === received
    )
  }
  function put(item: Change) {
    const previous = find(item.contact, item.net, incomingChange(item.kind))
    if (
      previous &&
      (previous.ts > item.ts || (previous.ts === item.ts && rank[previous.kind] >= rank[item.kind]))
    )
      return false
    entries.value = entries.value.filter((c) => c !== previous).concat(item)
    return true
  }
  function restore(raw: unknown, account: string) {
    if (!Array.isArray(raw)) return
    for (const c of raw) {
      if (
        !c ||
        typeof c.contact !== 'string' ||
        !['lxmf', 'meshcore', 'meshtastic'].includes(c.net) ||
        !Number.isSafeInteger(c.ts) ||
        c.ts < 1 ||
        c.ts > Math.floor(Date.now() / 1000) + 300
      )
        continue
      const [owner, peer] = incomingChange(c.kind) ? [c.contact, account] : [account, c.contact]
      if (c.kind === 'confirmed' || c.kind === 'acknowledged') {
        const ack = verifyWithdrawalAck(c.ack, owner, peer)
        if (!ack || ack.proof.net !== c.net || ack.proof.ts !== c.ts) continue
        put({ ...c, proof: ack.proof, ack })
      } else if (['received', 'pending', 'sent'].includes(c.kind)) {
        const proof = verifyRevocation(c.proof, owner, peer)
        if (!proof || proof.net !== c.net || proof.ts !== c.ts) continue
        put({ ...c, proof })
      } else if (c.kind === 'forgotten' || (c.kind === 'shared' && typeof c.dest === 'string'))
        put(c)
    }
  }
  function start(keys: AccountKeys, contact: string, net: MeshNet) {
    const previous = find(contact, net, false)
    if (previous?.kind === 'pending' || previous?.kind === 'sent') return previous.proof
    if (previous?.kind === 'confirmed') return null
    const now = Math.floor(Date.now() / 1000)
    if (previous && previous.ts > now + 300) return null
    // At the clock-skew limit equality still lets the withdrawal win.
    const ts = Math.min(now + 300, Math.max(now, (previous?.ts ?? 0) + 1))
    const proof = signRevocation(keys, contact, net, ts)
    put({ contact, net, ts, kind: 'pending', proof })
    return proof
  }
  function shared(contact: string, b: MeshBinding) {
    return put({ contact, net: b.net, ts: b.ts, kind: 'shared', dest: b.dest })
  }
  return { entries, put, find, restore, start, shared }
}

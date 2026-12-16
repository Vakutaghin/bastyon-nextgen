import { ref } from 'vue'
import {
  signRevocation,
  verifyRevocation,
  type AccountKeys,
  type MeshBinding,
  type MeshNet,
  type MeshRevocation,
} from '../binding'

type Change = { contact: string; net: MeshNet; ts: number } & (
  | { kind: 'forgotten' }
  | { kind: 'shared'; dest: string }
  | { kind: 'received' | 'pending'; proof: MeshRevocation }
)

export function routeChanges() {
  const entries = ref<Change[]>([])
  const incoming = (kind: Change['kind']) => kind === 'received' || kind === 'forgotten'
  function find(contact: string, net: MeshNet, received: boolean) {
    return entries.value.find(
      (c) => c.contact === contact && c.net === net && incoming(c.kind) === received
    )
  }
  function put(item: Change) {
    const previous = find(item.contact, item.net, incoming(item.kind))
    if (previous && (previous.ts > item.ts || (previous.ts === item.ts && item.kind === 'shared')))
      return
    entries.value = entries.value.filter((c) => c !== previous).concat(item)
  }
  function restore(raw: unknown, account: string) {
    if (!Array.isArray(raw)) return
    for (const c of raw) {
      if (
        !c ||
        typeof c.contact !== 'string' ||
        !['lxmf', 'meshcore', 'meshtastic'].includes(c.net) ||
        !Number.isSafeInteger(c.ts)
      )
        continue
      if (c.kind === 'received' || c.kind === 'pending') {
        const proof =
          c.kind === 'received'
            ? verifyRevocation(c.proof, c.contact, account)
            : verifyRevocation(c.proof, account, c.contact)
        if (!proof || proof.net !== c.net || proof.ts !== c.ts) continue
      } else if (c.kind !== 'forgotten' && (c.kind !== 'shared' || typeof c.dest !== 'string'))
        continue
      put(c)
    }
  }
  function start(keys: AccountKeys, contact: string, net: MeshNet) {
    const previous = find(contact, net, false)
    if (previous?.kind === 'pending') return previous.proof
    const ts = Math.max(Math.floor(Date.now() / 1000), (previous?.ts ?? 0) + 1)
    const proof = signRevocation(keys, contact, net, ts)
    put({ contact, net, ts, kind: 'pending', proof })
    return proof
  }
  function shared(contact: string, b: MeshBinding) {
    put({ contact, net: b.net, ts: b.ts, kind: 'shared', dest: b.dest })
  }
  return { entries, put, find, restore, start, shared }
}

import { useAuthStore } from '@/blockchain'
import {
  signBinding,
  signMeshCoreBinding,
  signMeshtasticBinding,
  type MeshNet,
  type MeshBinding,
  type AccountKeys,
} from '../binding'
import { deriveRnsIdentity } from '../reticulum/identity'
import { useMeshConnectionStore } from './mesh-connection-store'
import { useMeshtasticConnectionStore } from './meshtastic-connection-store'
import { useReticulumStore } from './reticulum-store'
import type { routeChanges } from './route-changes'
function toBytes(key: unknown): Uint8Array | null {
  if (key instanceof Uint8Array) return new Uint8Array(key)
  return null
}

export function ownBindingsFor(
  ensureLoaded: () => void,
  changes: ReturnType<typeof routeChanges>,
  order: MeshNet[]
) {
  /** Своя запись Reticulum — подписывается один раз за запуск. */
  let ownLxmf: Promise<MeshBinding | null> | null = null
  /** Своя запись MeshCore — на радио (его ключ), подписывает само радио. */
  let ownMeshCore: { key: string; binding: Promise<MeshBinding | null> } | null = null
  function accountKeys(): AccountKeys | null {
    const auth = useAuthStore()
    const privateKey = toBytes(auth.keyPair?.privateKey)
    const publicKey = toBytes(auth.keyPair?.publicKey)
    if (!auth.address || !privateKey || privateKey.length !== 32 || !publicKey) return null
    return { address: auth.address, privateKey, publicKey }
  }

  /** Своя запись Reticulum (identity выведена из ключа аккаунта). */
  function ownBinding(): Promise<MeshBinding | null> {
    ensureLoaded()
    ownLxmf ??= (async () => {
      const keys = accountKeys()
      if (!keys) return null
      return signBinding({ ...keys, identity: await deriveRnsIdentity(keys.privateKey) })
    })().catch(() => null)
    return ownLxmf
  }

  /**
   * Свои записи для чата Bastyon: Reticulum — если узел запущен; MeshCore и
   * Meshtastic — если радио подключено (MeshCore ещё и подписывает её сам).
   */
  async function ownBindings(
    contact?: string,
    selected: MeshNet[] = order
  ): Promise<MeshBinding[]> {
    ensureLoaded()
    const keys = accountKeys()
    if (!keys) return []
    const out: MeshBinding[] = []
    const next = (net: MeshNet) =>
      Math.max(
        Math.floor(Date.now() / 1000),
        (contact ? (changes.find(contact, net, false)?.ts ?? 0) : 0) + 1
      )
    if (contact) {
      ownLxmf = null
      ownMeshCore = null
    }
    if (selected.includes('lxmf') && useReticulumStore().status === 'running') {
      const lxmf = contact
        ? signBinding({ ...keys, identity: await deriveRnsIdentity(keys.privateKey) }, next('lxmf'))
        : await ownBinding()
      if (lxmf) out.push(lxmf)
    }
    const mc = useMeshConnectionStore()
    const session = mc.session
    if (selected.includes('meshcore') && mc.status === 'connected' && session) {
      const key = session.self.publicKey
      if (ownMeshCore?.key !== key) {
        ownMeshCore = {
          key,
          binding: signMeshCoreBinding(
            keys,
            key,
            (text) => session.sign(text),
            next('meshcore')
          ).catch(() => null),
        }
      }
      const b = await ownMeshCore.binding
      if (b) out.push(b)
    }
    const mt = useMeshtasticConnectionStore()
    if (selected.includes('meshtastic') && mt.status === 'connected' && mt.self?.publicKey) {
      out.push(signMeshtasticBinding(keys, mt.self.nodeNum, mt.self.publicKey, next('meshtastic')))
    }
    return out.filter((b) => b.ts <= Math.floor(Date.now() / 1000) + 300)
  }

  return {
    accountKeys,
    ownBinding,
    ownBindings,
    clear() {
      ownLxmf = null
      ownMeshCore = null
    },
  }
}

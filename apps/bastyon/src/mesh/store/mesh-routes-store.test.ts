// Mesh-маршруты к собеседникам: только подлинные записи связки, того, чья она
// должна быть, по одной на сеть (новее — вместо старой); узнанный маршрут
// учит сеть (узел Reticulum, контакт MeshCore, ключ Meshtastic); хранятся на
// аккаунт и перепроверяются при чтении; свои записи — по подключённым сетям.

import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as ecc from 'tiny-secp256k1'
import { ECPairFactory } from 'ecpair'
import { Buffer } from 'buffer'
import { ed25519 } from '@noble/curves/ed25519'
import { bytesToHex } from '@noble/hashes/utils'

const h = vi.hoisted(() => ({
  auth: {
    address: null as string | null,
    keyPair: null as null | { privateKey: Uint8Array; publicKey: Uint8Array },
  },
  rns: { status: 'running' as string },
  learn: vi.fn(async (_dest: string, _key: string) => {}),
  mc: {
    status: 'idle' as string,
    session: null as null | {
      self: { publicKey: string }
      contacts: Map<string, unknown>
      addContact: ReturnType<typeof vi.fn>
      sign: (data: Uint8Array) => Promise<Uint8Array | null>
    },
  },
  mt: {
    status: 'idle' as string,
    self: null as null | { nodeNum: number; publicKey: string | null },
    session: null as null | {
      node: (num: number) => { user?: { publicKey?: unknown } } | undefined
      addContact: ReturnType<typeof vi.fn>
    },
  },
}))

vi.mock('@/blockchain', () => ({ useAuthStore: () => h.auth }))
vi.mock('./reticulum-store', () => ({ useReticulumStore: () => h.rns }))
vi.mock('./mesh-connection-store', () => ({ useMeshConnectionStore: () => h.mc }))
vi.mock('./meshtastic-connection-store', () => ({ useMeshtasticConnectionStore: () => h.mt }))
vi.mock('../reticulum/rns-api', () => ({ rnsLearn: h.learn }))

import { generatePocketnetAddress } from '@/blockchain/core/addresses/address-generator'
import {
  signRevocation,
  signBinding,
  signMeshCoreBinding,
  signMeshtasticBinding,
  verifyBinding,
} from '../binding'
import { deriveRnsIdentity } from '../reticulum/identity'
import { BINDING_KIND, useMeshRoutesStore } from './mesh-routes-store'

const ECPair = ECPairFactory(ecc)

async function person(seed: number) {
  const privateKey = Uint8Array.from({ length: 32 }, (_, i) => i + seed)
  const publicKey = new Uint8Array(ECPair.fromPrivateKey(privateKey).publicKey)
  return {
    address: generatePocketnetAddress(Buffer.from(publicKey)).address,
    privateKey,
    publicKey,
    identity: await deriveRnsIdentity(privateKey),
  }
}

let alice: Awaited<ReturnType<typeof person>>
let bob: Awaited<ReturnType<typeof person>>
let carol: Awaited<ReturnType<typeof person>>

beforeEach(async () => {
  setActivePinia(createPinia())
  localStorage.clear()
  vi.clearAllMocks()
  alice ??= await person(1)
  bob ??= await person(40)
  carol ??= await person(80)
  h.auth.address = alice.address
  h.auth.keyPair = { privateKey: alice.privateKey, publicKey: alice.publicKey }
  h.rns.status = 'running'
  h.mc.status = 'idle'
  h.mc.session = null
  h.mt.status = 'idle'
  h.mt.self = null
  h.mt.session = null
})

describe('mesh routes', () => {
  it('keeps a genuine binding of the expected person and teaches the node', () => {
    const routes = useMeshRoutesStore()
    const b = signBinding(bob, 100)
    // Запись Боба, пришедшая «от Кэрол», — не маршрут к Кэрол.
    expect(routes.learn(b, 'matrix', { contact: carol.address })).toEqual([])
    expect(routes.learn({ ...b, dest: signBinding(carol).dest }, 'matrix')).toEqual([])
    const [route] = routes.learn(b, 'matrix', { contact: bob.address, name: 'Боб' })
    expect(route).toMatchObject({ contact: bob.address, via: 'matrix', name: 'Боб' })
    expect(routes.routeFor(bob.address)?.binding.dest).toBe(b.dest)
    expect(routes.contactForDest(b.dest)).toBe(bob.address)
    expect(h.learn).toHaveBeenCalledWith(b.dest, b.key)
    // Своя запись — не маршрут.
    expect(routes.learn(signBinding(alice), 'matrix')).toEqual([])
  })

  it('keeps one route per network, the newer one, in the order to try them', async () => {
    const routes = useMeshRoutesStore()
    const radio = bytesToHex(ed25519.getPublicKey(new Uint8Array(32).fill(5)))
    routes.learn(
      [
        signMeshtasticBinding(bob, 0x11223344, 'ab'.repeat(32), 100),
        await signMeshCoreBinding(bob, radio, null, 100),
        signBinding(bob, 200),
      ],
      'matrix',
      { contact: bob.address }
    )
    expect(routes.routesFor(bob.address).map((r) => r.binding.net)).toEqual([
      'lxmf',
      'meshcore',
      'meshtastic',
    ])
    routes.learn(signBinding(bob, 150), 'lxmf')
    expect(routes.routeFor(bob.address)?.binding.ts).toBe(200)
    routes.learn(signMeshtasticBinding(bob, 0x55667788, 'cd'.repeat(32), 300), 'matrix')
    expect(routes.routeFor(bob.address, 'meshtastic')?.binding.dest).toBe('55667788')
  })

  it('puts a radio route on the connected radio: a MeshCore contact, a Meshtastic key', async () => {
    const routes = useMeshRoutesStore()
    const radio = bytesToHex(ed25519.getPublicKey(new Uint8Array(32).fill(7)))
    h.mc.session = {
      self: { publicKey: 'ee'.repeat(32) },
      contacts: new Map(),
      addContact: vi.fn(async () => {}),
      sign: async () => null,
    }
    h.mt.session = { node: () => undefined, addContact: vi.fn(async () => {}) }
    routes.learn(
      [
        await signMeshCoreBinding(bob, radio, null),
        signMeshtasticBinding(bob, 0x0a0b0c0d, 'ab'.repeat(32)),
      ],
      'matrix',
      { contact: bob.address, name: 'Боб Бобович Бобов из Бобруйска' }
    )
    expect(h.mc.session.addContact).toHaveBeenCalledWith(
      expect.objectContaining({ publicKey: radio, type: 1, name: 'Боб Бобович Бобо' })
    )
    expect(h.mt.session.addContact).toHaveBeenCalledWith(0x0a0b0c0d, {
      publicKey: 'ab'.repeat(32),
      longName: 'Боб Бобович Бобо',
    })
    // Контакт уже на радио — второй раз не добавляется.
    h.mc.session.contacts.set(radio, {})
    routes.teachRadios()
    expect(h.mc.session.addContact).toHaveBeenCalledTimes(1)
  })

  it('stores routes per account and checks them again when reading', () => {
    useMeshRoutesStore().learn(signBinding(bob, 100), 'matrix')
    useMeshRoutesStore().markShared(bob.address)
    const key = `BST_MESH_ROUTES_${alice.address}`
    const stored = JSON.parse(localStorage.getItem(key)!)
    expect(stored.v).toBe(2)
    // Подделка в localStorage не проходит перепроверку.
    stored.routes[bob.address].lxmf.binding.dest = signBinding(carol).dest
    localStorage.setItem(key, JSON.stringify(stored))

    setActivePinia(createPinia())
    const again = useMeshRoutesStore()
    expect(again.routeFor(bob.address)).toBeNull()
    expect(again.hasShared(bob.address)).toBe(true)

    // Другой аккаунт маршрутов Алисы не видит.
    h.auth.address = carol.address
    expect(again.hasShared(bob.address)).toBe(false)
  })

  it('shares own bindings for the networks that are up, the radio signing its own', async () => {
    const routes = useMeshRoutesStore()
    h.rns.status = 'idle'
    expect(await routes.ownBindings()).toEqual([])

    const seed = new Uint8Array(32).fill(9)
    h.rns.status = 'running'
    h.mc.status = 'connected'
    h.mc.session = {
      self: { publicKey: bytesToHex(ed25519.getPublicKey(seed)) },
      contacts: new Map(),
      addContact: vi.fn(),
      sign: async (data) => ed25519.sign(data, seed),
    }
    h.mt.status = 'connected'
    h.mt.self = { nodeNum: 0xdeadbeef, publicKey: 'ab'.repeat(32) }
    const selected = await routes.ownBindings(bob.address, ['meshtastic'])
    expect(selected.map((b) => b.net)).toEqual(['meshtastic'])
    const own = await routes.ownBindings()
    expect(own.map((b) => b.net)).toEqual(['lxmf', 'meshcore', 'meshtastic'])
    expect(own.every((b) => verifyBinding(b) !== null)).toBe(true)
    expect(own[1]!.rsig).toBeDefined()
    expect(own[2]).toMatchObject({ dest: 'deadbeef', bastyon: alice.address })
  })

  it('attaches the own binding to the first LXMF message to a routed contact', async () => {
    const routes = useMeshRoutesStore()
    const b = signBinding(bob, 100)
    expect(await routes.customFor(b.dest)).toBeUndefined()
    routes.learn(b, 'matrix')
    const custom = (await routes.customFor(b.dest))!
    expect(custom.kind).toBe(BINDING_KIND)
    expect(await routes.customFor(b.dest)).toEqual(custom)
    routes.acceptedBinding(b.dest, custom)
    expect(JSON.parse(custom.data)).toMatchObject({ bastyon: alice.address })
    expect(await routes.customFor(b.dest)).toBeUndefined()
  })
})

describe('per-contact address changes', () => {
  it('rejects forged, wrong recipient and stale withdrawals and blocks replay even after restart', () => {
    const routes = useMeshRoutesStore()
    const b = signBinding(bob, 100)
    const revoke = signRevocation(bob, alice.address, 'lxmf', 101)
    routes.learn([b, signMeshtasticBinding(bob, 2, 'ab'.repeat(32), 90)], 'matrix')
    for (const proof of [
      { ...revoke, net: 'meshtastic' },
      { ...revoke, ts: 110 },
      signRevocation(bob, carol.address, 'lxmf', 101),
      signRevocation(carol, alice.address, 'lxmf', 101),
      signRevocation(bob, alice.address, 'lxmf', 99),
    ]) {
      expect(routes.receiveRevocation(proof, bob.address)).toBe(false)
    }
    expect(routes.routeFor(bob.address)?.binding).toEqual(b)
    expect(routes.receiveRevocation(revoke, bob.address)).toBe(true)
    setActivePinia(createPinia())
    const fresh = useMeshRoutesStore()
    expect(fresh.learn(b, 'lxmf')).toEqual([])
    expect(fresh.changesFor(bob.address)).toMatchObject([{ kind: 'received', net: 'lxmf' }])
    expect(fresh.routesFor(bob.address).map((r) => r.binding.net)).toEqual(['meshtastic'])
    expect(fresh.learn(signBinding(bob, 102), 'matrix')).toHaveLength(1)
    expect(fresh.receiveRevocation(revoke, bob.address)).toBe(false)
  })
  it('accepts withdrawal before a first binding, and locally forgets only the selected route', () => {
    const routes = useMeshRoutesStore()
    const b = signBinding(bob, 100)
    routes.receiveRevocation(signRevocation(bob, alice.address, 'lxmf', 100), bob.address)
    expect(routes.learn(b, 'lxmf')).toHaveLength(0)
    const radio = signMeshtasticBinding(bob, 1, 'ab'.repeat(32), 101)
    routes.learn(radio, 'matrix')
    routes.forget(bob.address, 'meshtastic')
    routes.reset()
    expect(routes.learn(radio, 'matrix')).toHaveLength(0)
    expect(
      routes.learn(signMeshtasticBinding(bob, 1, 'ab'.repeat(32), 102), 'matrix')
    ).toHaveLength(1)
  })
  it('prevents automatic reshare until a newer manual binding and permits retry of pending proof', async () => {
    const routes = useMeshRoutesStore()
    const b = signBinding(bob)
    routes.learn(b, 'matrix')
    const own = await routes.ownBindings(bob.address)
    routes.markShared(bob.address, own)
    const proof = routes.revoke(bob.address, 'lxmf')!
    expect(proof.ts).toBeGreaterThan(own[0]!.ts)
    routes.reset()
    expect(routes.changesFor(bob.address)).toMatchObject([{ kind: 'pending' }])
    expect(routes.revoke(bob.address, 'lxmf')).toEqual(proof)
    expect(await routes.customFor(b.dest)).toBeUndefined()
    const again = await routes.ownBindings(bob.address)
    expect(again[0]!.ts).toBeGreaterThan(proof.ts)
    routes.markShared(bob.address, again)
    expect(routes.changesFor(bob.address)).toMatchObject([{ kind: 'shared' }])
  })
  it('shares just the connected radio without a running Reticulum node', async () => {
    h.rns.status = 'idle'
    h.mt.status = 'connected'
    h.mt.self = { nodeNum: 20, publicKey: 'aa'.repeat(32) }
    const bindings = await useMeshRoutesStore().ownBindings(bob.address)
    expect(bindings.map((b) => verifyBinding(b)?.net)).toEqual(['meshtastic'])
  })
})

it.each([false, true])(
  'blocks both contacts sharing a node across restart, same key %s',
  (same) => {
    const r = useMeshRoutesStore()
    const a = signMeshtasticBinding(bob, 10, 'ab'.repeat(32), 1)
    const b = signMeshtasticBinding(carol, 10, (same ? 'ab' : 'cd').repeat(32), 2)
    for (const item of same ? [b, a] : [a, b]) r.learn(item, 'matrix')
    r.reset()
    expect(r.contactForDest(a.dest, 'meshtastic')).toBeNull()
    for (const peer of [bob, carol]) expect(r.routesFor(peer.address)[0]?.conflict).toBe(true)
    r.forget(bob.address, 'meshtastic')
    expect(r.contactForDest(a.dest, 'meshtastic')).toBe(carol.address)
  }
)

it.each([false, true])('restores a withdrawal regardless of timeline order %s', async (reverse) => {
  const r = useMeshRoutesStore()
  const theirs = signBinding(bob, 4)
  r.learn(theirs, 'matrix')
  const old = signBinding(alice, 10)
  const revoke = signRevocation(alice, bob.address, 'lxmf', 11)
  if (reverse) r.markShared(bob.address, [old])
  r.restoreWithdrawal(revoke, bob.address)
  expect(r.recipients()[0]?.kind).toBe('sent')
  if (!reverse) r.markShared(bob.address, [old])
  r.reset()
  expect(await r.customFor(theirs.dest)).toBeUndefined()
  r.markShared(bob.address, [signBinding(alice, 12)])
  expect(await r.customFor(theirs.dest)).toBeDefined()
})
it('rejects a future binding and a future withdrawal without poisoning subsequent updates', () => {
  const r = useMeshRoutesStore()
  const now = Math.floor(Date.now() / 1000)
  expect(r.learn(signBinding(bob, now + 3600), 'matrix')).toEqual([])
  expect(
    r.receiveRevocation(signRevocation(bob, alice.address, 'lxmf', now + 3600), bob.address)
  ).toBe(false)
  expect(r.receiveRevocation(signRevocation(bob, alice.address, 'lxmf', now), bob.address)).toBe(
    true
  )
  expect(r.learn(signBinding(bob, now), 'matrix')).toEqual([])
  expect(r.learn(signBinding(bob, now + 1), 'matrix')).toHaveLength(1)
})

describe('mesh address privacy', () => {
  it('requires the actual recipient to sign the exact withdrawal and restores both sides independently', async () => {
    const r = useMeshRoutesStore()
    const theirs = signBinding(bob, 2)
    r.learn(theirs, 'matrix')
    const [mine] = await r.ownBindings(bob.address)
    r.markShared(bob.address, [mine!])
    const proof = r.revoke(bob.address, 'lxmf')!
    expect(r.recipients()[0]?.kind).toBe('pending')
    r.restoreWithdrawal(proof, bob.address)
    expect(r.recipients()[0]?.kind).toBe('sent')
    expect(await r.customFor(theirs.dest)).toBeUndefined()
    h.auth.address = bob.address
    h.auth.keyPair = bob
    expect(r.recipients()).toEqual([])
    r.learn(mine, 'matrix')
    expect(r.acknowledge(alice.address, 'lxmf')).toBeNull()
    expect(r.receiveRevocation(proof, alice.address)).toBe(true)
    const ack = r.acknowledge(alice.address, 'lxmf')!
    r.restoreAck(ack, alice.address, true)
    r.reset()
    expect(r.changesFor(alice.address)[0]?.kind).toBe('acknowledged')
    expect(r.learn(mine, 'matrix')).toEqual([])
    h.auth.address = alice.address
    h.auth.keyPair = alice
    r.restoreAck({ ...ack, sig: '00'.repeat(64) }, bob.address, false)
    r.restoreAck(ack, carol.address, false)
    expect(r.recipients().map((c) => c.kind)).toEqual(['sent'])
    localStorage.removeItem('BST_MESH_ROUTES_' + alice.address)
    r.reset()
    r.restoreAck(ack, bob.address, false)
    r.restoreWithdrawal(proof, bob.address)
    r.markShared(bob.address, [mine!])
    r.reset()
    expect(r.recipients().map((c) => c.kind)).toEqual(['confirmed'])
    r.learn(theirs, 'matrix')
    expect(await r.customFor(theirs.dest)).toBeUndefined()
    r.markShared(bob.address, await r.ownBindings(bob.address))
    r.restoreAck(ack, bob.address, false)
    expect(r.recipients().map((c) => c.kind)).toEqual(['shared'])
  })

  it('keeps contact blocks across restarts, key changes and other profiles', async () => {
    const r = useMeshRoutesStore()
    const b = signBinding(bob, 100)
    const next = signBinding({ ...bob, identity: carol.identity }, 101)
    r.setKnownOnly(true)
    r.learn(b, 'lxmf')
    expect(r.acceptsLxmf(b.dest, true)).toBe(false)
    r.learn(b, 'matrix')
    expect(r.acceptsLxmf(b.dest, true)).toBe(true)
    r.learn(signBinding(bob, 101), 'matrix')
    expect(r.acceptsLxmf(b.dest, true)).toBe(true)
    expect(r.acceptsLxmf(b.dest, false)).toBe(false)
    expect(r.setLxmfRule(b.dest, 'block')).toBe(true)
    r.reset()
    expect(await r.customFor(b.dest)).toBeUndefined()
    expect(r.acceptsLxmf(b.dest, true)).toBe(false)
    r.learn({ ...next, ts: 102 }, 'matrix')
    expect(r.routeFor(bob.address)?.binding.dest).toBe(b.dest)
    r.learn(signBinding({ ...bob, identity: carol.identity }, 102), 'matrix')
    expect(r.setLxmfRule(next.dest, 'allow')).toBe(false)
    expect(r.setLxmfRule(b.dest, 'allow')).toBe(false)
    expect(r.acceptsLxmf(next.dest, true)).toBe(false)
    expect(await r.customFor(next.dest)).toBeUndefined()
    h.auth.address = carol.address
    expect(r.lxmfSettings()).toEqual({ knownOnly: false, rules: [] })
    expect(r.acceptsLxmf(b.dest, true)).toBe(true)
    h.auth.address = alice.address
    expect(r.acceptsLxmf(next.dest, true)).toBe(false)
    r.setLxmfRule(b.dest, null)
    expect(r.acceptsLxmf(next.dest, true)).toBe(true)
    expect(r.acceptsLxmf(next.dest, false)).toBe(false)
  })

  it('does not silently claim persistence when storage fails', () => {
    const r = useMeshRoutesStore()
    const b = signBinding(bob)
    const set = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    try {
      expect(r.setLxmfRule(b.dest, 'block')).toBe(false)
      expect(r.unsaved).toBe(true)
      expect(r.acceptsLxmf(b.dest, true)).toBe(false)
    } finally {
      set.mockRestore()
    }
  })
})

it('withdraws even at the five minute clock skew boundary and rejects anything later', () => {
  const now = Math.floor(Date.now() / 1000)
  const r = useMeshRoutesStore()
  r.markShared(bob.address, [signBinding(alice, now + 300)])
  const proof = r.revoke(bob.address, 'lxmf')!
  expect(proof.ts).toBeGreaterThanOrEqual(now + 300)
  h.auth.address = bob.address
  r.learn(signBinding(alice, proof.ts), 'matrix')
  expect(r.receiveRevocation(proof, alice.address)).toBe(true)
  expect(r.learn(signBinding(alice, proof.ts), 'matrix')).toEqual([])
  expect(r.learn(signBinding(alice, now + 1000), 'matrix')).toEqual([])
})

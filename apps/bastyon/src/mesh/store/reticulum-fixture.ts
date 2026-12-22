import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, vi } from 'vitest'

const h = vi.hoisted(() => {
  const auth = {
    address: 'PAliceAddressXXXXXXXXXXXXXXXXXXXX' as string | null,
    keyPair: { privateKey: new Uint8Array(32).fill(1) as Uint8Array | null },
  }
  const tor = { wantsTor: false }
  const rns = {
    onEvent: null as null | ((ev: unknown) => void),
    start: vi.fn(async (_o: unknown, cb: (ev: unknown) => void) => {
      rns.onEvent = cb
      return { address: 'aa'.repeat(16), identityHash: 'bb'.repeat(16) }
    }),
    stop: vi.fn(async () => {}),
    status: vi.fn(async () => ({ running: true, interfaces: [], paths: 0, propagationNode: null })),
    stored: vi.fn(async (_id: string) => {}),
    send: vi.fn(async (..._args: unknown[]) => ({ id: 'msg-1' })),
    setPropagationNode: vi.fn(async (_h: string | null) => {}),
    paper: vi.fn(async (_to: string, _text: string) => ({ uri: 'lxm://cGFwZXI' })),
  }
  // Модуль mesh-сетей приложения для компьютера; required: false — Android.
  const meshModule = {
    required: false,
    supported: true,
    installed: true,
    refresh: vi.fn(async () => {}),
    install: vi.fn(async () => {
      meshModule.installed = meshModule.supported
      return meshModule.installed
    }),
  }
  return { auth, tor, rns, meshModule }
})

vi.mock('@/blockchain', () => ({ useAuthStore: () => h.auth }))
vi.mock('@/stores/tor-store', () => ({ useTorStore: () => h.tor }))
vi.mock('@/stores/mesh-module-store', () => ({ useMeshModuleStore: () => h.meshModule }))
vi.mock('@/composables/use-browser-notifications', () => ({ notifyMessage: vi.fn() }))
vi.mock('@/assets/sounds/glass.mp3', () => ({ default: 'glass.mp3' }))
vi.mock('../reticulum/rns-api', () => ({
  isRnsAvailable: () => true,
  rnsStart: h.rns.start,
  rnsStop: h.rns.stop,
  rnsStatus: h.rns.status,
  rnsSend: h.rns.send,
  rnsAnnounce: vi.fn(async () => {}),
  rnsSetPropagationNode: h.rns.setPropagationNode,
  rnsStored: h.rns.stored,
  rnsSync: vi.fn(async () => {}),
  rnsPaper: h.rns.paper,
  rnsLearn: vi.fn(async () => {}),
}))

import { db, resetDbAvailabilityForTests } from '@/db/database'
import { useMeshChatStore } from './mesh-chat-store'
const SELF = 'aa'.repeat(16)
const BOB = 'b0'.repeat(16)

beforeEach(async () => {
  resetDbAvailabilityForTests()
  await Promise.all(db.tables.map((t) => t.clear()))
  localStorage.clear()
  setActivePinia(createPinia())
  h.auth.address = 'PAliceAddressXXXXXXXXXXXXXXXXXXXX'
  h.auth.keyPair.privateKey = new Uint8Array(32).fill(1)
  h.tor.wantsTor = false
  Object.assign(h.meshModule, { required: false, supported: true, installed: true })
  vi.clearAllMocks()
})

// onEvent не ждет receiveLxmf. Диалог появляется до записи сообщения,
// а незавершенная запись может попасть в базу уже после очистки в beforeEach.
function trackIncoming() {
  const received = vi.spyOn(useMeshChatStore(), 'receiveLxmf')
  return async () => {
    await Promise.all(received.mock.results.map((result) => result.value))
    received.mockRestore()
  }
}

export { h, SELF, BOB, trackIncoming }

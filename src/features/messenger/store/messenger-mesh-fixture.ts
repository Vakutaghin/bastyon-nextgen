import { beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'

import type { Dialog, Message } from '../types'

const h = vi.hoisted(() => {
  const matrix = {
    client: null as null | { getUserId: () => string },
    getClient: vi.fn(() => matrix.client),
    login: vi.fn(async () => false),
    getRooms: vi.fn(() => []),
    getRoom: vi.fn((): object | null => null),
    getAccountData: vi.fn(() => null),
    getBaseUrl: () => '',
    addressToHex: (a: string) => a,
    hexToAddress: (hex: string) =>
      (hex.match(/../g) ?? []).map((b) => String.fromCharCode(parseInt(b, 16))).join(''),
    stop: vi.fn(),
    purgeLocalData: vi.fn(async () => {}),
    setPresenceVisible: vi.fn(async () => {}),
    leaveAndForgetRoom: vi.fn(async () => {}),
  }
  const auth = { isUserAuthenticated: true, address: 'PAlice', keyPair: { privateKey: 'k' } }
  const chat = {
    currentUser: { id: 'me', name: 'me', avatar: '' },
    messages: {} as Record<string, unknown[]>,
    pcryptoService: null,
    ensurePcryptoInitialized: vi.fn(),
    hydrateDecryptedCache: vi.fn(async () => {}),
    attachOutbox: vi.fn(async () => {}),
    loadMessages: vi.fn(async () => {}),
    sendMessage: vi.fn(async () => {}),
    retryMessage: vi.fn(async () => {}),
    discardMessage: vi.fn(async () => {}),
    reset: vi.fn(),
  }
  const profiles = { userProfiles: {}, fetchProfiles: vi.fn(async () => {}), reset: vi.fn() }
  const mesh = null as unknown as MeshFake
  const connection = {
    reset: vi.fn(async () => {}),
    autostart: vi.fn(async () => {}),
    status: 'idle',
    self: null as null | { publicKey: string },
    session: null as null | { contacts: Map<string, unknown> },
  }
  const meshtastic = {
    reset: vi.fn(async () => {}),
    autostart: vi.fn(async () => {}),
    status: 'idle',
    self: null as null | { nodeNum: number },
  }
  const reticulum = {
    reset: vi.fn(async () => {}),
    autostart: vi.fn(async () => {}),
    address: null as string | null,
    status: 'idle',
  }
  type Route = { contact: string; binding: { net: string; dest: string; key?: string } }
  const routes = {
    list: [] as Route[],
    routesFor: vi.fn((c: string | null) => routes.list.filter((r) => r.contact === c)),
    changesFor: () => [],
    teachRadios: vi.fn(),
    reset: vi.fn(),
  }
  return { matrix, auth, chat, profiles, mesh, connection, meshtastic, reticulum, routes }
})

vi.mock('@/i18n', () => ({ t: (k: string) => k }))
vi.mock('@/services/logger', () => ({ logger: { scope: () => ({ error: vi.fn() }) } }))
vi.mock('@/blockchain', () => ({ useAuthStore: () => h.auth }))
vi.mock('../services/matrix-service', () => ({ matrixService: h.matrix }))
vi.mock('../room-helpers', () => ({
  findExistingRoomByAddress: vi.fn(),
  getPartnerMatrixId: () => null,
}))
vi.mock('./messenger-chat-store', () => ({ useMessengerChatStore: () => h.chat }))
vi.mock('./messenger-profile-cache', () => ({ useMessengerProfileCache: () => h.profiles }))
vi.mock('./messenger-store/use-matrix-listeners', () => ({ registerMatrixListeners: vi.fn() }))
vi.mock('./messenger-store/use-dialog-mapping', () => ({
  useDialogMapping: () => ({ mapRoomToDialog: async () => null, refreshUnreadCounts: vi.fn() }),
}))
vi.mock('@/mesh/store/mesh-chat-store', () => ({ useMeshChatStore: () => h.mesh }))
vi.mock('@/mesh/store/mesh-connection-store', () => ({
  useMeshConnectionStore: () => h.connection,
}))
vi.mock('@/mesh/store/meshtastic-connection-store', () => ({
  useMeshtasticConnectionStore: () => h.meshtastic,
}))
vi.mock('@/mesh/store/reticulum-store', () => ({ useReticulumStore: () => h.reticulum }))
vi.mock('@/mesh/store/mesh-routes-store', () => ({ useMeshRoutesStore: () => h.routes }))
vi.mock('@/services/toast/app-toast', () => ({ appToast: { error: vi.fn() } }))

const MESH_ID = 'mesh:mc:aaaaaaaaaaaa:u:bbbbbbbbbbbb'

type MeshFake = ReturnType<typeof makeMesh>

function makeMesh() {
  const meshMessage: Message = {
    id: `${MESH_ID}|1`,
    chatId: MESH_ID,
    senderId: 'mesh:mc:u:bbbbbbbbbbbb',
    senderName: 'Bob',
    text: 'по радио',
    type: 'text',
    timestamp: 3000,
    read: true,
    status: 'sent',
    transport: 'meshcore',
  }
  return reactive({
    dialogs: [{ id: MESH_ID }] as Array<{ id: string }>,
    messengerDialogs: [dialog(MESH_ID, 3000, 2, 'meshcore')],
    ensureLoaded: vi.fn(async () => {}),
    openDialog: vi.fn(async () => {}),
    messengerMessages: vi.fn(() => [meshMessage]),
    send: vi.fn(async () => ({ ok: true })),
    sendAttachments: vi.fn(async () => ({ ok: true })),
    retry: vi.fn(async () => true),
    deleteDialog: vi.fn(async () => {}),
    reset: vi.fn(),
    purgeAccount: vi.fn(async () => {}),
    ensureLxmfDialog: vi.fn(async (self: string, dest: string) => {
      const id = `mesh:lx:${self}:u:${dest}`
      if (!h.mesh.dialogs.some((d) => d.id === id)) h.mesh.dialogs.push({ id })
      return id
    }),
    ensureDirectDialog: vi.fn(async (self: string, contact: { publicKey: string }) => {
      const id = `mesh:mc:${self.slice(0, 12)}:u:${contact.publicKey.slice(0, 12)}`
      if (!h.mesh.dialogs.some((d) => d.id === id)) h.mesh.dialogs.push({ id })
      return id
    }),
    ensureMeshtasticDirectDialog: vi.fn(
      async (self: number, node: { num: number; name: string; publicKey?: string }) => {
        const key = (n: number) => (n >>> 0).toString(16).padStart(8, '0')
        const id = `mesh:mt:${key(self)}:u:${key(node.num)}`
        if (!h.mesh.dialogs.some((d) => d.id === id)) h.mesh.dialogs.push({ id })
        return id
      }
    ),
    canSend: vi.fn(() => true),
    markRead: vi.fn(),
  })
}

function dialog(id: string, ts: number, unread: number, transport?: 'meshcore'): Dialog {
  return {
    id,
    partner: { id, name: id },
    unreadCount: unread,
    lastMessage: {
      id: `${id}|last`,
      chatId: id,
      senderId: 'x',
      text: 't',
      type: 'text',
      timestamp: ts,
      read: false,
      status: 'sent',
      transport,
    },
    transport,
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  h.mesh = makeMesh()
  h.routes.list = []
  h.reticulum.address = null
  h.reticulum.status = 'idle'
  h.connection.status = 'idle'
  h.connection.self = null
  h.connection.session = null
  h.meshtastic.status = 'idle'
  h.meshtastic.self = null
})

export { h, MESH_ID, dialog }

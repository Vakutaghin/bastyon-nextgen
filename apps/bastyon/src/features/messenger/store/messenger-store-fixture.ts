import { afterEach, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'

import type { Dialog } from '../types'

const h = vi.hoisted(() => {
  const client = {
    retryImmediately: vi.fn(),
    getUserId: () => '@50416c696365:matrix.pocketnet.app',
  }
  const matrix = {
    client: null as typeof client | null,
    rooms: [] as { dialog: Dialog; roomId?: string }[],
    getClient: vi.fn((): typeof client | null => matrix.client),
    login: vi.fn(async (): Promise<boolean> => {
      matrix.client = client
      return true
    }),
    getRooms: vi.fn(() => matrix.rooms),
    getRoom: vi.fn((): { getMyMembership: () => string } | null => null),
    acceptInvite: vi.fn(async () => true),
    getBaseUrl: () => '',
    addressToHex: (a: string) => Buffer.from(a).toString('hex'),
    hexToAddress: (hex: string) => Buffer.from(hex, 'hex').toString(),
    stop: vi.fn(() => {
      matrix.client = null
    }),
    purgeLocalData: vi.fn(async () => {}),
    leaveAndForgetRoom: vi.fn(async () => {}),
    on: vi.fn(),
    getAccountData: vi.fn((): unknown => undefined),
    setAccountData: vi.fn(async () => {}),
    setPresenceVisible: vi.fn(async () => {}),
    createDirectRoom: vi.fn(async (): Promise<string | null> => '!new:host'),
    joinIfInvited: vi.fn(async () => {}),
    setRoomPinned: vi.fn(async () => {}),
  }
  /** Синк принёс собеседника в новую комнату (MatrixService.waitForMember). */
  const service = { waitForMember: vi.fn(async () => true) }
  const toast = { error: vi.fn() }
  const auth = {
    isUserAuthenticated: true,
    address: 'PAlice' as string | null,
    keyPair: { privateKey: 'k' } as object | null,
  }
  /** Чат-стор: реактивный, пересоздаётся в beforeEach (см. makeChat). */
  const chat = null as unknown as ChatFake
  const profiles = {
    userProfiles: {} as Record<string, unknown>,
    fetchProfiles: vi.fn(async () => {}),
    reset: vi.fn(),
  }
  /** Колбэк маппинга комнаты — тест может вклиниться в середину загрузки. */
  const onMapRoom = { fn: null as null | (() => void | Promise<void>) }
  const refreshUnreadCounts = vi.fn()
  return { matrix, service, toast, auth, chat, profiles, onMapRoom, refreshUnreadCounts }
})

vi.mock('@/i18n', () => ({ t: (k: string) => k }))
vi.mock('@/services/logger', () => ({ logger: { scope: () => ({ error: vi.fn() }) } }))
vi.mock('@/blockchain', () => ({ useAuthStore: () => h.auth }))
vi.mock('../services/matrix-service', () => ({ matrixService: h.matrix, MatrixService: h.service }))
vi.mock('@/services/toast/app-toast', () => ({ appToast: h.toast }))
vi.mock('../room-helpers', () => ({
  findExistingRoomByAddress: vi.fn(() => null),
  getPartnerMatrixId: () => null,
}))
vi.mock('./messenger-chat-store', () => ({ useMessengerChatStore: () => h.chat }))
vi.mock('./messenger-profile-cache', () => ({ useMessengerProfileCache: () => h.profiles }))
vi.mock('./messenger-store/use-matrix-listeners', () => ({ registerMatrixListeners: vi.fn() }))
vi.mock('../lib/channel-feed', () => ({
  fetchChannelPage: vi.fn(async () => ({ posts: [], hasMore: false })),
}))
vi.mock('./messenger-store/use-dialog-mapping', () => ({
  useDialogMapping: () => ({
    mapRoomToDialog: async (room: { dialog: Dialog }) => {
      await h.onMapRoom.fn?.()
      return room.dialog
    },
    refreshUnreadCounts: h.refreshUnreadCounts,
  }),
}))

type ChatFake = ReturnType<typeof makeChat>

function makeChat() {
  return reactive({
    currentUser: { id: 'me', name: 'me', avatar: '' },
    messages: {} as Record<string, unknown[]>,
    pcryptoService: null,
    ensurePcryptoInitialized: vi.fn(),
    hydrateDecryptedCache: vi.fn(async () => {}),
    attachOutbox: vi.fn(async () => {}),
    loadMessages: vi.fn(async () => {}),
    sendMessage: vi.fn(async () => {}),
    // Как настоящий стор: при сбросе объект пользователя заменяется новым.
    reset: vi.fn(() => {
      h.chat.currentUser = { id: 'me', name: 'me', avatar: '' }
    }),
  })
}

function memStorage() {
  const store = new Map<string, string>()
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size
    },
  }
}

function dialog(id: string, text = 'hi'): Dialog {
  return {
    id,
    partner: { id: `@${id}:host`, name: `Name ${id}` },
    unreadCount: 1,
    lastMessage: {
      id: `$${id}`,
      chatId: id,
      senderId: '@peer:host',
      text,
      type: 'text',
      timestamp: 1000,
      read: false,
      status: 'sent',
    },
  }
}

const matrixId = (address: string) => `@${Buffer.from(address).toString('hex')}:host`

const snapshotOf = (address: string): Dialog[] =>
  (
    JSON.parse(localStorage.getItem(`BST_MSG_DIALOGS_${address}`) ?? '{"dialogs":[]}') as {
      dialogs: Dialog[]
    }
  ).dialogs

function saveSnapshot(address: string, dialogs: Dialog[]) {
  localStorage.setItem(`BST_MSG_DIALOGS_${address}`, JSON.stringify({ v: 1, dialogs }))
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memStorage())
  setActivePinia(createPinia())
  vi.clearAllMocks()
  h.matrix.client = null
  h.matrix.login.mockImplementation(async () => {
    h.matrix.client = {
      retryImmediately: vi.fn(),
      getUserId: () => '@50416c696365:matrix.pocketnet.app',
    }
    return true
  })
  h.matrix.rooms = []
  h.auth.address = 'PAlice'
  h.chat = makeChat()
  h.onMapRoom.fn = null
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

export { h, dialog, matrixId, saveSnapshot, snapshotOf }

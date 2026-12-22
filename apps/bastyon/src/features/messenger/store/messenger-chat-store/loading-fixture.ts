import { afterEach, beforeEach, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { setActivePinia } from 'pinia'
const { matrix } = vi.hoisted(() => ({
  matrix: {
    getClient: vi.fn(),
    getRoom: vi.fn(),
    joinIfInvited: vi.fn(async () => {}),
    acceptInvite: vi.fn(async (_roomId: string): Promise<boolean> => true),
    setPresenceVisible: vi.fn(async () => {}),
  },
}))

vi.mock('../../services/matrix-service', () => ({ matrixService: matrix }))
vi.mock('../../helpers', () => ({
  getRoomTimelineEvents: (room: { events: unknown[] }) => room.events,
  isMessageEvent: () => true,
}))

import { useMessageLoading } from './use-message-loading'

import type { Message } from '../../types'

type Ev = { id: string; ts: number }

const stuckDecrypt = new Set<string>()

const client = {
  getUserId: () => '@me:host',
  paginateEventTimeline: vi.fn(async () => {}),
}

function fakeRoom(roomId: string, events: Ev[]) {
  return {
    roomId,
    events,
    loadMembersIfNeeded: vi.fn(async () => {}),
    getLiveTimeline: () => ({ getEvents: () => events }),
  }
}

function setup() {
  const messages = reactive<Record<string, { id: string }[]>>({})
  const uiStore = reactive({
    activeChatId: null as string | null,
    isMessagesLoading: false,
    isInitInProgress: false,
    syncState: 'STOPPED',
    dialogs: [] as { id: string; invite?: { by: string } }[],
  })
  const chatCrypto = {
    ensurePcryptoInitialized: vi.fn(),
    waitForPcrypto: vi.fn(async () => true),
    pcryptoService: ref({}),
  }
  const mapping = {
    // Расшифровка `stuckDecrypt` не кончается; без расшифровки — заглушка.
    mapEventToMessage: vi.fn(async (e: Ev, skipDecryption = false) =>
      skipDecryption
        ? { id: e.id, timestamp: e.ts, text: 'заглушка' }
        : stuckDecrypt.has(e.id)
          ? new Promise(() => {})
          : { id: e.id, timestamp: e.ts, text: 'ok' }
    ),
    enrichMessagesWithReactions: vi.fn(),
  }
  // Копия на устройстве: по умолчанию пуста — лента как есть.
  const archive = {
    readChat: vi.fn(async (_chatId: string): Promise<Message[]> => []),
    mergeInto: vi.fn(async (_chatId: string, server: unknown[]) => ({
      messages: server,
      more: false,
    })),
    save: vi.fn(async () => 0),
    hasCopy: vi.fn(() => false),
  }
  const api = useMessageLoading(
    { messages, uiStore, archive } as never,
    chatCrypto as never,
    mapping as never
  )
  return { api, messages, uiStore, archive }
}

/** Matrix вошёл и прошёл первый синк: комнаты известны. */
function matrixReady(uiStore: { syncState: string }, rooms: ReturnType<typeof fakeRoom>[]) {
  matrix.getClient.mockReturnValue(client)
  matrix.getRoom.mockImplementation((id: string) => rooms.find((r) => r.roomId === id) ?? null)
  uiStore.syncState = 'PREPARED'
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  stuckDecrypt.clear()
  matrix.getClient.mockReturnValue(null)
  matrix.getRoom.mockReturnValue(null)
})

afterEach(() => {
  vi.useRealTimers()
  setActivePinia(undefined as never)
})

export { matrix, client, setup, matrixReady, fakeRoom, stuckDecrypt, type Ev }

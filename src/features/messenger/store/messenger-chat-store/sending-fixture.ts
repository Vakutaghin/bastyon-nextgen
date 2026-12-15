// Отправка текста: эхо в ленте живёт под id копии события в SDK
// (`~<комната>:<txnId>`) и после ответа сервера получает настоящий id. Свой
// текст сразу лежит в кэше расшифровок — ни копия, ни история не показывают
// «*** Encrypted Message ***», даже пока ключа группы ещё нет.

import { beforeEach, vi } from 'vitest'

const { matrix, encryptKey, isTetatetchat, toastError } = vi.hoisted(() => ({
  toastError: vi.fn(),
  matrix: {
    getRoom: vi.fn(() => ({ roomId: '!dm:host', loadMembersIfNeeded: async () => {} })),
    joinIfInvited: vi.fn(async () => {}),
    makeTxnId: vi.fn(() => 'm1.1'),
    getClient: () => ({ getUserId: () => '@me:host' }),
    sendEncryptedDirectMessage: vi.fn(async () => ({ event_id: '$real' })),
    sendEncryptedTextMessage: vi.fn(async () => ({ event_id: '$group' })),
    sendMessage: vi.fn(async () => ({ event_id: '$plain' })),
    sendReaction: vi.fn(async () => ({})),
    sendStateEvent: vi.fn(async () => ({})),
    redactEvent: vi.fn(async () => ({})),
    sendArchiveRedact: vi.fn(async () => ({})),
  },
  encryptKey: vi.fn(async () => ({ keys: 'CIPHER', block: 10 })),
  isTetatetchat: vi.fn(() => true),
}))

vi.mock('@/i18n', () => ({ t: (k: string) => k }))
vi.mock('@/services/toast/app-toast', () => ({ appToast: { error: toastError } }))
vi.mock('../../services/matrix-service', () => ({ matrixService: matrix }))
vi.mock('../../services/encryption-service', () => ({
  encryptTextWithSecret: vi.fn(async () => 'HEX'),
}))
vi.mock('../../services/group-encryption', () => ({
  computeGroupUsershash: () => 'hash',
  findCommonKeyStateEvent: () => null,
  decryptGroupCommonKey: vi.fn(),
}))
vi.mock('../../helpers', async (importOriginal) => ({
  departedDirectPeer: (await importOriginal<typeof import('../../helpers')>()).departedDirectPeer,
  // Лента комнаты — настоящая: по ней txn-state ищет дошедшее событие.
  getRoomTimelineEvents: (await importOriginal<typeof import('../../helpers')>())
    .getRoomTimelineEvents,
  isTetatetchat,
  getAddressFromMatrixId: () => 'PPARTNER',
  getMatrixId: (a: string) => a,
}))
vi.mock('../../room-helpers', () => ({ getPartnerMatrixId: () => '@peer:host' }))

import type { Message } from '../../types'
import { useMessageSending } from './use-message-sending'

const ROOM = '!dm:host'
const LOCAL = `~${ROOM}:m1.1`

function setup() {
  const messages: Record<string, Message[]> = {}
  const cache = new Map<string, string>()
  const decryptionCache = {
    get: (id: string) => cache.get(id),
    has: (id: string) => cache.has(id),
    set: vi.fn((id: string, text: string) => cache.set(id, text)),
    persist: vi.fn(),
  }
  const ctx = {
    messages,
    currentUser: { value: { id: '@me:host', name: 'me' } },
    authStore: { isUserAuthenticated: true },
    uiStore: { isInitInProgress: false },
    profileCache: { userProfiles: {}, isUnresolved: vi.fn(() => false) },
    archive: { remove: vi.fn(async () => {}) },
  }
  const crypto = {
    ensurePcryptoInitialized: vi.fn(),
    waitForPcrypto: vi.fn(),
    pcryptoService: { value: { encryptKey } },
    getOrderedMemberIds: vi.fn(() => ['@me:host', '@peer:host']),
    collectPcryptoUsers: vi.fn(async () => [{ id: '@me:host' }, { id: '@peer:host' }]),
    pickRoomBlock: vi.fn(async () => 10),
    decryptionCache,
  }
  // Outbox без базы: что лежало бы на устройстве.
  const outbox = {
    kept: [] as string[],
    forgotten: [] as string[],
    hold: vi.fn(),
    payload: () => undefined,
    async keep(message: Message) {
      this.kept.push(message.id)
    },
    async forget(id: string) {
      this.forgotten.push(id)
    },
  }
  return {
    api: useMessageSending(ctx as never, crypto as never, outbox as never),
    outbox,
    messages,
    cache,
    decryptionCache,
    archive: ctx.archive,
    crypto,
    profileCache: ctx.profileCache,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  isTetatetchat.mockReturnValue(true)
  // Неизрасходованный mockReturnValueOnce clearAllMocks не снимает — он ушёл бы в следующий тест.
  matrix.makeTxnId.mockReset().mockReturnValue('m1.1')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

export { matrix, encryptKey, isTetatetchat, toastError, ROOM, LOCAL, setup }

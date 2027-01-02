import { vi, beforeEach } from 'vitest'
import { ref } from 'vue'

const { room, matrix, chat } = vi.hoisted(() => {
  const room = {
    roomId: '!c:host',
    loadMembersIfNeeded: vi.fn(async () => {}),
    getJoinRule: vi.fn(() => 'invite'),
  }
  /** Личный ли чат — подменяет isTetatetchat. */
  const chat = { direct: true }
  type Send = (
    chatId: string,
    data: unknown,
    onProgress: (l: number, t?: number) => void
  ) => Promise<void>
  const send = (): Send => async () => {}
  const matrix = {
    getClient: vi.fn(() => ({})),
    getRoom: vi.fn(() => room),
    sendAudio: vi.fn(send()),
    sendImage: vi.fn(send()),
    sendVideo: vi.fn(send()),
    sendFile: vi.fn(send()),
    uploadContent: vi.fn(async () => 'mxc://poster'),
    makeTxnId: vi.fn(() => 'm1.1'),
  }
  return { room, matrix, chat }
})

vi.mock('../../services/matrix-service', () => ({ matrixService: matrix }))
vi.mock('../../services/encryption-service', () => ({
  encryptAudioBlob: vi.fn(async () => ({ encryptedBlob: new Blob(['enc']), secretStr: 'S' })),
  sealWaveform: vi.fn(
    async (samples: number[], secret: string) => `sealed:${secret}:${samples.length}`
  ),
}))
/** Что декодер «услышал» в записи: null — формат движку не знаком. */
const decoded = vi.hoisted(() => ({ samples: [0.1, 0.5, 0.2, 1] as number[] | null }))
vi.mock('../../lib/voice-waveform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/voice-waveform')>()),
  decodeVoice: vi.fn(async () =>
    decoded.samples ? { samples: decoded.samples, duration: 3 } : null
  ),
}))
vi.mock('../../services/media-encrypt', () => ({
  encryptBlobWithRandomKey: vi.fn(async () => ({
    encryptedBlob: new Blob(['enc']),
    secretStr: 'S',
  })),
  wrapKeyForRoom: vi.fn(async () => ({ wrapped: true })),
}))
vi.mock('../../services/media-metadata', () => ({
  extractImageDimensions: vi.fn(async () => ({ w: 10, h: 20 })),
  // По умолчанию фото уже чистое и небольшое; свой тест подменяет результат.
  stripPhotoMetadata: vi.fn(async (blob: Blob) => blob),
  prepareChatPhoto: vi.fn(async (blob: Blob) => blob),
  extractVideoMetadata: vi.fn(async () => ({ duration: 1.5, w: 30, h: 40, posterBlob: null })),
}))
vi.mock('../../helpers', async (importOriginal) => ({
  departedDirectPeer: (await importOriginal<typeof import('../../helpers')>()).departedDirectPeer,
  // Лента комнаты — настоящая: по ней txn-state ищет дошедшее событие.
  getRoomTimelineEvents: (await importOriginal<typeof import('../../helpers')>())
    .getRoomTimelineEvents,
  getAddressFromMatrixId: (id: string) => (id === '@peer:host' ? 'PSupport' : 'POther'),
  isTetatetchat: () => chat.direct,
}))

import { useMediaSending } from './use-media-sending'
/** Outbox без базы: что сохранили бы на устройстве. */
function fakeOutbox() {
  const payloads = new Map<string, unknown>()
  return {
    kept: [] as string[],
    forgotten: [] as string[],
    attach: vi.fn(),
    detach: vi.fn(),
    hold(id: string, payload: unknown) {
      payloads.set(id, payload)
    },
    payload: (id: string) => payloads.get(id),
    async keep(message: { id: string }) {
      this.kept.push(message.id)
    },
    async forget(id: string) {
      this.forgotten.push(id)
      payloads.delete(id)
    },
  }
}

function setup(memberIds: string[] = ['@me:host', '@peer:host']) {
  const messages: Record<string, { id: string; type?: string; status: string; url?: string }[]> = {}
  const ctx = {
    messages,
    currentUser: ref({ id: '@me:host', name: 'me' }),
    uiStore: { isInitInProgress: false },
  }
  const chatCrypto = {
    ensurePcryptoInitialized: vi.fn(),
    waitForPcrypto: vi.fn(),
    pcryptoService: ref({ encryptKey: vi.fn(async () => ({ audio: true })) }),
    getOrderedMemberIds: vi.fn(() => memberIds),
    collectPcryptoUsers: vi.fn(async () =>
      memberIds.map((id) => ({ id, keys: Array(12).fill('key') }))
    ),
    getCurrentBlockHeight: vi.fn(async () => 100),
    pickRoomBlock: vi.fn(async () => 42),
  }
  const outbox = fakeOutbox()
  const api = useMediaSending(ctx as never, chatCrypto as never, outbox as never)
  return { api, messages, chatCrypto, outbox }
}

beforeEach(() => {
  vi.clearAllMocks()
  matrix.getClient.mockReturnValue({})
  matrix.getRoom.mockReturnValue(room)
  room.getJoinRule.mockReturnValue('invite')
  chat.direct = true
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: vi.fn(() => 'blob:local'),
    revokeObjectURL: vi.fn(),
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

export { room, matrix, chat, decoded, setup }

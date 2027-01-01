// Голосовое зашифрованного чата: волна открывается ключом файла без скачивания
// звука; ключ pcrypto разворачивает один раз — и для волны, и для звука по
// «Слушать»; не развернулся (ключи собеседника ещё не пришли) — пробует снова.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const { matrix, crypto } = vi.hoisted(() => ({
  matrix: { getRoom: vi.fn(() => ({ roomId: '!c:host' })) },
  crypto: {
    openWaveform: vi.fn(async (_sealed: string, _secret: string) => [0.5, 1]),
    decryptAudioBlob: vi.fn(async (_blob: Blob, _secret: string) => new Blob(['plain'])),
  },
}))

vi.mock('../../services/matrix-service', () => ({ matrixService: matrix }))
vi.mock('../../services/encryption-service', () => crypto)

import { useMediaTransfer } from './use-media-transfer'
import type { Message } from '../../types'

function voice(info: Message['info']): Message {
  return {
    id: '$voice',
    chatId: '!c:host',
    senderId: '@bob:host',
    text: '',
    type: 'audio',
    url: 'https://srv/voice',
    info,
    timestamp: 1,
    read: true,
    status: 'sent',
  }
}

function setup(secret: string | null = ' S ') {
  const decryptEvent = vi.fn(async () => secret)
  const api = useMediaTransfer({
    pcryptoService: ref({ decryptEvent }),
    getOrderedMemberIds: () => ['@me:host', '@bob:host'],
    collectPcryptoUsers: async () => [],
  } as never)
  return { api, decryptEvent }
}

beforeEach(() => vi.clearAllMocks())

describe('useMediaTransfer: голосовое зашифрованного чата', () => {
  it('волна — ключом файла; звук потом — без второго разворота ключа', async () => {
    const { api, decryptEvent } = setup()
    const message = voice({ secrets: { keys: 'k' }, waveformEncrypted: 'ab12' })

    expect(await api.decryptVoiceWaveform(message)).toEqual([0.5, 1])
    expect(crypto.openWaveform).toHaveBeenCalledWith('ab12', 'S')
    await api.decryptAudioData(new Blob(['enc']), message)
    expect(crypto.decryptAudioBlob).toHaveBeenLastCalledWith(expect.any(Blob), 'S')
    expect(decryptEvent).toHaveBeenCalledTimes(1)
  })

  it('волны в событии нет — ключ не трогаем', async () => {
    const { api, decryptEvent } = setup()
    expect(await api.decryptVoiceWaveform(voice({ secrets: { keys: 'k' } }))).toBeNull()
    expect(decryptEvent).not.toHaveBeenCalled()
  })

  it('ключ не развернулся — не запоминается, следующий раз пробует снова', async () => {
    const { api, decryptEvent } = setup(null)
    const message = voice({ secrets: { keys: 'k' }, waveformEncrypted: 'ab12' })
    expect(await api.decryptVoiceWaveform(message)).toBeNull()
    await Promise.resolve()
    expect(await api.decryptVoiceWaveform(message)).toBeNull()
    expect(decryptEvent).toHaveBeenCalledTimes(2)
    expect(crypto.openWaveform).not.toHaveBeenCalled()
  })
})

const fetchMedia = vi.hoisted(() => vi.fn())
vi.mock('@/helpers/api/request', () => ({ matrixFetch: fetchMedia }))

describe('chat image downloads', () => {
  const picture: Message = { ...voice({}), type: 'image', url: 'https://test/photo' }
  const ok = () => new Response(new Blob(['bytes'], { type: 'image/jpeg' }))
  it('shares the request, retries transient failures and replaces a broken cached image on demand', async () => {
    const { api } = setup()
    const create = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValueOnce('blob:1')
      .mockReturnValueOnce('blob:2')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    fetchMedia
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(ok())
      .mockResolvedValueOnce(ok())
    const load = () => api.fetchAndDecryptMedia(picture)
    expect(await Promise.all([load(), load()])).toEqual(['blob:1', 'blob:1'])
    expect(await load()).toBe('blob:1')
    expect(fetchMedia).toHaveBeenCalledTimes(2)
    expect(await api.fetchAndDecryptMedia(picture, 'image/jpeg', true)).toBe('blob:2')
    expect(revoke).toHaveBeenCalledWith('blob:1')
    api.revokeDecryptedMedia()
    expect(revoke).toHaveBeenCalledWith('blob:2')
    create.mockRestore()
    revoke.mockRestore()
  })
  it('does not automatically retry a missing image', async () => {
    const { api } = setup()
    fetchMedia.mockResolvedValueOnce(new Response(null, { status: 404 }))
    expect(await api.fetchAndDecryptMedia(picture)).toBeNull()
    expect(fetchMedia).toHaveBeenCalledTimes(1)
  })
})

it.each(['file', 'video', 'audio'] as const)(
  'cancels stale %s requests on refresh and logout',
  async (type) => {
    const { api } = setup()
    const message = { ...voice({}), type }
    const signals: AbortSignal[] = []
    fetchMedia.mockImplementation((_url, init) => {
      signals.push(init.signal)
      return new Promise(() => {})
    })
    const old = api.fetchAndDecryptMedia(message)
    await vi.waitFor(() => expect(signals).toHaveLength(1))
    const fresh = api.fetchAndDecryptMedia(message, undefined, true)
    await vi.waitFor(() => expect(signals).toHaveLength(2))
    expect(signals[0]?.aborted).toBe(true)
    expect(signals[1]?.aborted).toBe(false)
    api.revokeDecryptedMedia()
    expect(signals[1]?.aborted).toBe(true)
    expect(await Promise.all([old, fresh])).toEqual([null, null])
  }
)

it('limits inactivity after Tor is ready and restarts the deadline on each chunk', async () => {
  vi.useFakeTimers()
  try {
    const { api } = setup()
    let start!: () => void
    let stream!: ReadableStreamDefaultController<Uint8Array>
    fetchMedia.mockImplementationOnce(
      (_url, _init, opts) =>
        new Promise((resolve) => {
          start = () => {
            opts.onRoute('tor')
            resolve(
              new Response(
                new ReadableStream<Uint8Array>({
                  start(c) {
                    stream = c
                  },
                })
              )
            )
          }
        })
    )
    const job = api.fetchAndDecryptMedia(voice({}))
    await vi.advanceTimersByTimeAsync(140000)
    start()
    await vi.advanceTimersByTimeAsync(80000)
    stream.enqueue(new Uint8Array([1]))
    await vi.advanceTimersByTimeAsync(80000)
    expect(fetchMedia.mock.lastCall![1].signal.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(10001)
    expect(await job).toBeNull()
    expect(fetchMedia.mock.lastCall![1].signal.aborted).toBe(true)
  } finally {
    vi.useRealTimers()
  }
})

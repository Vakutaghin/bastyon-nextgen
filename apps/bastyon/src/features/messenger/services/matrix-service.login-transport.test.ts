// Настоящий Matrix SDK и маршрутизация. Вместо Android-плагина - управляемый ответ.
import { Buffer } from 'buffer'
import type { KeyPair } from '@/blockchain/types/keys'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTorStore } from '@/stores/tor-store'
import { MatrixService } from './matrix-service'
import { nativeFetch } from '@/helpers/api/request-native'
import { changeTorRoute } from '@/helpers/tor/route-lifetime'
import { TOR_WAIT_TIMEOUT_MS } from '@/helpers/tor/tor-gate'

vi.mock('@/helpers/api/request-native', () => ({
  isNativeMatrixRequest: () => true,
  nativeFetch: vi.fn(),
}))

const native = vi.mocked(nativeFetch)
const failed = vi.fn()
let service: MatrixService
let tor: ReturnType<typeof useTorStore>

beforeEach(() => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  tor = useTorStore()
  tor.available = tor.enabled = true
  tor.status = 'bootstrapping'
  service = new MatrixService()
  service.configure('https://chat.invalid')
  vi.spyOn(service, 'init').mockResolvedValue(true)
  failed.mockReset()
  native.mockReset().mockImplementation(
    (_url, init) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError'))
        )
      })
  )
})

afterEach(() => {
  service.stop()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const login = () => service.login('PAlice', 'fake', undefined, failed)

describe('вход в Matrix на Android', () => {
  it('45 с запуска Tor и 35 с ответа проходят за одну попытку', async () => {
    native.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 35_000))
      return Response.json({ access_token: 'fake', user_id: '@alice:chat.invalid' })
    })
    const pending = login()
    await vi.advanceTimersByTimeAsync(45_000)
    expect(native).not.toHaveBeenCalled()
    expect(failed).not.toHaveBeenCalled()
    tor.status = 'ready'
    await vi.advanceTimersByTimeAsync(35_000)
    await expect(pending).resolves.toBe(true)
    expect(native).toHaveBeenCalledTimes(1)
    expect(native.mock.calls[0]?.[2]).toBe(true)
    expect(service.init).toHaveBeenCalledTimes(1)
  })

  it('если Tor так и не запустился, ошибка относится к Tor', async () => {
    const pending = login()
    await vi.advanceTimersByTimeAsync(TOR_WAIT_TIMEOUT_MS)
    await expect(pending).resolves.toBe(false)
    expect(native).not.toHaveBeenCalled()
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'tor',
        stage: 'login',
        detail: 'tor route=tor wait=120000ms',
      })
    )
  })

  it('на 121-й секунде холодного запуска отправляется только свежий вход', async () => {
    const first = login()
    await vi.advanceTimersByTimeAsync(121_000)
    await expect(first).resolves.toBe(false)
    expect(native).not.toHaveBeenCalled()
    tor.status = 'ready'
    native.mockResolvedValueOnce(
      Response.json({ access_token: 'fake', user_id: '@alice:chat.invalid' })
    )
    await expect(login()).resolves.toBe(true)
    expect(native).toHaveBeenCalledTimes(1)
    expect(service.init).toHaveBeenCalledTimes(1)
  })

  it('сбой туннеля при входе с ключом не вызывает регистрацию и не раскрывает текст ошибки', async () => {
    tor.status = 'ready'
    native.mockRejectedValueOnce(
      new TypeError('IOException: tor_not_ready https://chat.invalid/?secret')
    )
    const pair = { privateKey: Buffer.alloc(32, 7) } as unknown as KeyPair
    await expect(service.login('PAlice', pair, undefined, failed)).resolves.toBe(false)
    expect(native).toHaveBeenCalledTimes(1)
    expect(failed).toHaveBeenCalledWith({
      kind: 'tor',
      stage: 'login',
      detail: 'tor route=tor request=0ms',
    })
  })

  it.each(['connect', 'write', 'read'])('этап OkHttp %s без текста исключения', async (phase) => {
    tor.status = 'ready'
    native.mockRejectedValueOnce(
      new TypeError('SocketTimeoutException: timer=' + phase + ' secret')
    )
    await expect(login()).resolves.toBe(false)
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({
        detail: 'timeout timer=' + phase + ' route=tor request=0ms',
      })
    )
  })

  it('HTTP 429 сохраняет Retry-After и режим подключения', async () => {
    tor.status = 'ready'
    native.mockResolvedValueOnce(
      Response.json(
        { errcode: 'M_LIMIT_EXCEEDED' },
        { status: 429, headers: { 'Retry-After': '90' } }
      )
    )
    await expect(login()).resolves.toBe(false)
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({
        retryAfterMs: 90000,
        detail: 'HTTP 429 M_LIMIT_EXCEEDED route=tor request=0ms',
      })
    )
    expect(native).toHaveBeenCalledTimes(1)
  })

  it('разрыв маршрута во время POST не выдается за таймаут сервера', async () => {
    tor.status = 'ready'
    const pending = login()
    await vi.advanceTimersByTimeAsync(900)
    changeTorRoute()
    await expect(pending).resolves.toBe(false)
    expect(native).toHaveBeenCalledTimes(1)
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'tor',
        detail: 'tor route=tor request=900ms',
      })
    )
  })

  it('отзывает поздний ответ после смены аккаунта', async () => {
    tor.status = 'ready'
    native
      .mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 2000))
        return Response.json({ access_token: 'fake', user_id: '@alice:chat.invalid' })
      })
      .mockResolvedValueOnce(Response.json({}))
    const pending = login()
    await vi.advanceTimersByTimeAsync(1000)
    service.stop()
    await vi.advanceTimersByTimeAsync(1000)
    await expect(pending).resolves.toBe(false)
    expect(service.init).not.toHaveBeenCalled()
    expect(native).toHaveBeenCalledTimes(2)
    expect(String(native.mock.calls[1]?.[0])).toMatch(/\/logout$/)
  })

  it.each(['disable', 'stop'])('ожидание прерывается при %s, запроса нет', async (action) => {
    const pending = login()
    await vi.advanceTimersByTimeAsync(1000)
    if (action === 'stop') service.stop()
    else tor.enabled = false
    await vi.advanceTimersByTimeAsync(0)
    tor.status = 'ready'
    await expect(pending).resolves.toBe(false)
    expect(native).not.toHaveBeenCalled()
  })

  it.each([
    ['direct', 30_000],
    ['tor', 60_000],
  ] as const)(
    'зависший запрос %s отменяется со своей причиной и временем',
    async (route, limit) => {
      tor.enabled = route === 'tor'
      tor.status = 'ready'
      const pending = login()
      await vi.advanceTimersByTimeAsync(limit - 1)
      expect(failed).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      await expect(pending).resolves.toBe(false)
      expect(native).toHaveBeenCalledTimes(1)
      expect(failed).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'timeout',
          detail: 'timeout route=' + route + ' request=' + limit + 'ms timer=login',
        })
      )
    }
  )
})

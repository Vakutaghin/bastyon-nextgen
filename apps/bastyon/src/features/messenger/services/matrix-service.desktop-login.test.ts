// Реальный Matrix SDK и маршрутизация Bastyon, вместо plugin-http - ответ Tauri.
import { Buffer } from 'buffer'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { KeyPair } from '@/blockchain/types/keys'
import { useTorStore } from '@/stores/tor-store'
import { MatrixService } from './matrix-service'

const desktop = vi.hoisted(() => vi.fn<typeof fetch>())
vi.mock('@/helpers/api/request-tor', async (original) => ({
  ...(await original<typeof import('@/helpers/api/request-tor')>()),
  getTauriFetch: async () => desktop,
}))

describe('вход в Matrix через Tauri', () => {
  const failed = vi.fn()
  let service: MatrixService
  const pair = { privateKey: Buffer.alloc(32, 7) } as unknown as KeyPair
  const login = () => service.login('PAlice', pair, undefined, failed)

  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    useTorStore().enabled = false
    service = new MatrixService()
    service.configure('https://chat.invalid')
    vi.spyOn(service, 'init').mockResolvedValue(true)
    desktop.mockReset().mockRejectedValue(new Error('unexpected extra request'))
    failed.mockReset()
  })

  afterEach(() => {
    service.stop()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it.each([
    ['error sending request for url (https://chat.invalid/?secret)', 'network phase=send'],
    ['url not allowed on the configured scope: https://chat.invalid', 'network phase=scope'],
    ['error following redirect for url (https://chat.invalid/)', 'network phase=redirect'],
    ['matrix-send:dns', 'network phase=send cause=dns'],
    ['matrix-send:tls', 'network phase=send cause=tls'],
    ['matrix-send:certificate', 'network phase=send cause=certificate'],
    ['matrix-send:refused:10061', 'network phase=send cause=refused os=10061'],
    ['matrix-send:reset:104', 'network phase=send cause=reset os=104'],
    ['matrix-send:unreachable', 'network phase=send cause=unreachable'],
    ['matrix-send:unknown', 'network phase=send cause=unknown'],
    ['matrix-send:dns:10060 https://chat.invalid/?token=secret', 'network'],
    ['matrix-send:private_marker', 'network'],
    ['unknown secret', 'network'],
  ])(
    'обрабатывает строку IPC без передачи ее содержимого в диагностику, случай %#',
    async (error, detail) => {
      desktop.mockRejectedValueOnce(error)
      await expect(login()).resolves.toBe(false)
      expect(desktop).toHaveBeenCalledTimes(1)
      expect(failed).toHaveBeenCalledWith({
        stage: 'login',
        kind: 'network',
        detail: detail + ' route=direct request=0ms',
      })
    }
  )

  it('отличает системный таймаут TCP от таймера входа', async () => {
    desktop.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20_001))
      throw 'matrix-send:tcp_timeout:10060'
    })
    const pending = login()
    await vi.advanceTimersByTimeAsync(20_001)
    await expect(pending).resolves.toBe(false)
    expect(desktop).toHaveBeenCalledTimes(1)
    expect(failed).toHaveBeenCalledWith({
      stage: 'login',
      kind: 'timeout',
      detail: 'timeout phase=send cause=tcp_timeout os=10060 route=direct request=20001ms',
    })
  })

  it.each(['availability', 'register'])('привязывает причину к этапу %s', async (stage) => {
    desktop.mockResolvedValueOnce(Response.json({ errcode: 'M_FORBIDDEN' }, { status: 403 }))
    if (stage === 'register') desktop.mockResolvedValueOnce(Response.json({ available: true }))
    desktop.mockRejectedValueOnce('matrix-send:dns')
    await expect(login()).resolves.toBe(false)
    expect(desktop).toHaveBeenCalledTimes(stage === 'register' ? 3 : 2)
    expect(failed).toHaveBeenCalledWith({
      stage,
      kind: 'network',
      detail: 'network phase=send cause=dns route=direct request=0ms',
    })
  })

  it('при обрыве тела ответа не начинает регистрацию', async () => {
    desktop.mockResolvedValueOnce(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error('error decoding response body: secret')
          },
        })
      )
    )
    await expect(login()).resolves.toBe(false)
    expect(desktop).toHaveBeenCalledTimes(1)
    expect(failed).toHaveBeenCalledWith({
      stage: 'login',
      kind: 'network',
      detail: 'network phase=body route=direct request=0ms',
    })
  })

  it('учитывает Retry-After, даже если тело ответа 429 оборвалось', async () => {
    desktop.mockResolvedValueOnce(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error('secret')
          },
        }),
        { status: 429, headers: { 'Retry-After': '60' } }
      )
    )
    await expect(login()).resolves.toBe(false)
    expect(desktop).toHaveBeenCalledTimes(1)
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({
        stage: 'login',
        kind: 'server',
        detail: 'HTTP 429 phase=body route=direct request=0ms',
        retryAfterMs: 60_000,
      })
    )
  })

  it('сохраняет таймаут нативного транспорта внутри SDK', async () => {
    desktop.mockRejectedValueOnce(new DOMException('Timeout', 'TimeoutError'))
    await expect(login()).resolves.toBe(false)
    expect(desktop).toHaveBeenCalledTimes(1)
    expect(failed).toHaveBeenCalledWith({
      stage: 'login',
      kind: 'timeout',
      detail: 'timeout route=direct request=0ms',
    })
  })

  it('таймер действует до конца чтения ответа', async () => {
    desktop.mockImplementationOnce(
      async (_, init) =>
        new Response(
          new ReadableStream({
            start(controller) {
              init?.signal?.addEventListener('abort', () => controller.error('Request cancelled'))
            },
          })
        )
    )
    const pending = login()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(failed).toHaveBeenCalledWith({
      stage: 'login',
      kind: 'timeout',
      detail: 'timeout phase=body route=direct request=30000ms timer=login',
    })
    await expect(pending).resolves.toBe(false)
    expect(desktop).toHaveBeenCalledTimes(1)
  })
})

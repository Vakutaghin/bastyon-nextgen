// Tor на Android: те же команды и события через плагин Tor, окно — через Tor
// (без запрета медиа), а включённый Tor Android помнит сам.

import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({
  plugin: true,
  registration: vi.fn(),
  policy: vi.fn(async () => ({ available: true, wanted: false, storageError: false })),
  direct: vi.fn(async () => {}),
  call: vi.fn(),
  guard: vi.fn(async () => {}),
  listener: null as null | ((e: { event: string; payload: unknown }) => void),
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
    isPluginAvailable: (name: string) => native.plugin && name === 'Tor',
  },
  registerPlugin: () => ({
    call: native.call,
    policy: native.policy,
    direct: native.direct,
    guard: native.guard,
    addListener: async (_: string, cb: (e: { event: string; payload: unknown }) => void) => {
      native.registration()
      native.listener = cb
      return { remove: async () => {} }
    },
  }),
}))
const tauri = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: tauri.invoke }))

import { TOR_MEDIA_META_ID } from './tor-media-policy'
import { torInvoke, torListen } from './tor-bridge'
import { appFetch, matrixFetch } from '@/helpers/api/fetch-strategies'
import { useHeaderLayoutStore } from '@/stores/header-layout-store'
import { useHeaderLayout } from '@/features/navigation/use-header-layout'
import { torStoreHooks, useTorStore } from '@/stores/tor-store'

const snapshot = (status: string) => ({
  status,
  bootstrap_pct: 0,
  socks_port: 9250,
  control_port: 9251,
  use_bridges: true,
  bridge_kind: 'auto',
})

describe('tor-bridge на Android', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    native.call.mockReset()
    native.plugin = true
    native.guard.mockReset()
    native.policy.mockReset()
    native.direct.mockReset()
    native.call.mockImplementation(async ({ command }: { command: string }) => ({
      value:
        command === 'tor_set_bridges'
          ? { snapshot: snapshot('off'), rejected: [] }
          : snapshot(command === 'tor_start' ? 'bootstrapping' : 'off'),
    }))
    tauri.invoke.mockReset()
    localStorage.clear()
    document.getElementById(TOR_MEDIA_META_ID)?.remove()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('команда — в плагин с аргументами invoke, ответ — его value', async () => {
    native.call.mockResolvedValue({ value: snapshot('ready') })
    const snap = await torInvoke<{ status: string }>('tor_stop', { restart: true })
    expect(snap.status).toBe('ready')
    expect(native.call).toHaveBeenCalledWith({ command: 'tor_stop', args: { restart: true } })
    expect(tauri.invoke).not.toHaveBeenCalled()
  })

  it('отказ — строка ошибки Rust, как у invoke Tauri', async () => {
    native.call.mockRejectedValue(new Error('tor_not_ready: status=Bootstrapping'))
    await expect(torInvoke('tor_fetch', { req: {} })).rejects.toBe(
      'tor_not_ready: status=Bootstrapping'
    )
  })

  it('ошибка регистрации Android не оставляет обработчик и не ломает повтор', async () => {
    const lost = vi.fn()
    const live = vi.fn()
    native.registration.mockImplementationOnce(() => {
      throw new Error('offline')
    })
    await expect(torListen('event-test', lost)).rejects.toThrow('offline')
    const remove = await torListen('event-test', live)
    native.listener?.({ event: 'event-test', payload: 1 })
    expect(lost).not.toHaveBeenCalled()
    expect(live).toHaveBeenCalledOnce()
    remove()
  })

  it('события плагина раздаются по именам, отписка работает', async () => {
    const a = vi.fn()
    const b = vi.fn()
    const offA = await torListen('tor:ws:1:message', a)
    await torListen('tor:state', b)
    native.listener?.({ event: 'tor:ws:1:message', payload: { kind: 'text', data: 'hi' } })
    native.listener?.({ event: 'tor:state', payload: snapshot('ready') })
    expect(a).toHaveBeenCalledWith({ kind: 'text', data: 'hi' })
    expect(b).toHaveBeenCalledWith(snapshot('ready'))
    offA()
    native.listener?.({ event: 'tor:ws:1:message', payload: { kind: 'text', data: 'again' } })
    expect(a).toHaveBeenCalledTimes(1)
  })

  it('медиа ждут подтверждения прокси туннеля даже после успешного guard', async () => {
    native.call.mockImplementation(async ({ command }: { command: string }) => ({
      value:
        command === 'tor_set_bridges'
          ? { snapshot: snapshot('off'), rejected: [] }
          : snapshot('bootstrapping'),
    }))
    const store = useTorStore()
    expect(store.available).toBe(true)
    expect(store.builtin).toBe(true)
    await store.enable()
    expect(native.guard).toHaveBeenCalled()
    // Прокси окна включается раньше, чем Tor запускают.
    const guardOrder = native.guard.mock.invocationCallOrder[0]!
    const startCall = native.call.mock.calls.findIndex((c) => c[0].command === 'tor_start')
    expect(guardOrder).toBeLessThan(native.call.mock.invocationCallOrder[startCall]!)
    expect(store.wantsTor).toBe(true)
    expect(store.mediaBypassesTor).toBe(true)
    store.applySnapshot({ ...snapshot('ready'), webview_ready: true } as never)
    expect(store.mediaBypassesTor).toBe(false)
    expect(document.getElementById(TOR_MEDIA_META_ID)).toBeNull()
    expect(await store.uninstall()).toBe(false)
  })

  it('чистый профиль дожидается подтверждения direct без tor_stop', async () => {
    const store = useTorStore()
    expect(store.routingMode).toBe('wait')
    await store.hydrate()
    expect(native.direct).toHaveBeenCalledTimes(1)
    expect(native.guard).not.toHaveBeenCalled()
    expect(store.routingMode).toBe('direct')
    expect(native.call.mock.calls.map((c) => c[0].command)).not.toContain('tor_stop')
  })

  it.each([
    [null, true],
    ['0', true],
    ['1', false],
  ] as const)('сверяет localStorage=%s и Android=%s', async (local, wanted) => {
    if (local !== null) localStorage.setItem('tor:enabled', local)
    native.policy.mockResolvedValueOnce({ available: true, wanted, storageError: false })
    const store = useTorStore()
    await store.hydrate()
    await store.hydrate()
    expect(store.enabled).toBe(true)
    expect(store.routingMode).toBe('wait')
    expect(localStorage.getItem('tor:enabled')).toBe('1')
    expect(native.direct).not.toHaveBeenCalled()
    expect(native.guard).toHaveBeenCalledTimes(1)
    expect(native.call.mock.calls.map((c) => c[0].command)).toEqual([
      'tor_set_bridges',
      'tor_status',
      'tor_start',
    ])
  })

  it('возвращает скрытый значок только на время ошибки', async () => {
    native.plugin = false
    localStorage.setItem('tor:enabled', '1')
    const layout = useHeaderLayoutStore()
    layout.loaded = true
    layout.header = [{ id: 'tor', visible: false }]
    const { headerItems } = useHeaderLayout()
    const store = useTorStore()
    await store.hydrate()
    expect(headerItems.value).toEqual(['tor'])
    vi.spyOn(torStoreHooks, 'reload').mockImplementation(() => {})
    await store.disable()
    expect(headerItems.value).toEqual([])
    expect(layout.header?.[0]?.visible).toBe(false)
  })

  it('отказ снятия прокси не открывает прямой маршрут', async () => {
    native.direct.mockRejectedValueOnce(new Error('tor_webview'))
    const store = useTorStore()
    await store.hydrate()
    expect(store.routeProblem).toBe('window')
    expect(store.routingMode).toBe('failed')
    expect(store.windowBlocked).toBe(true)
  })

  it('пропавший плагин не открывает RPC и Matrix, выключение доступно', async () => {
    native.plugin = false
    localStorage.setItem('tor:enabled', '1')
    const store = useTorStore()
    await store.hydrate()
    expect(store.available).toBe(false)
    expect(store.wantsTor).toBe(true)
    expect(store.routingMode).toBe('failed')
    expect(store.mediaBypassesTor).toBe(true)
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('direct'))
    for (const send of [appFetch, matrixFetch]) {
      await expect(send('https://service.test/path')).rejects.toMatchObject({
        name: 'TorNotReadyError',
      })
    }
    expect(fetch).not.toHaveBeenCalled()
    expect(tauri.invoke).not.toHaveBeenCalled()
    vi.spyOn(torStoreHooks, 'reload').mockImplementation(() => {})
    await store.disable()
    expect(store.routingMode).toBe('direct')
    expect(localStorage.getItem('tor:enabled')).toBe('0')
  })

  it('отсутствие библиотеки не стирает выбор Android', async () => {
    native.policy.mockResolvedValueOnce({ available: false, wanted: true, storageError: false })
    const store = useTorStore()
    await store.hydrate()
    expect(store.available).toBe(false)
    expect(store.routingMode).toBe('failed')
    expect(store.routeProblem).toBe('module')
    expect(native.direct).not.toHaveBeenCalled()
    expect(localStorage.getItem('tor:enabled')).toBe('1')
    await store.disable()
    expect(native.call).toHaveBeenCalledWith({ command: 'tor_stop', args: {} })
    expect(store.routingMode).toBe('direct')
  })

  it('не открывает сеть при ошибках обоих хранилищ', async () => {
    native.policy.mockResolvedValueOnce({ available: true, wanted: false, storageError: true })
    const store = useTorStore()
    await store.hydrate()
    expect(store.routeProblem).toBe('storage')
    setActivePinia(createPinia())
    vi.stubGlobal('localStorage', {
      getItem() {
        throw new Error('read')
      },
    })
    const next = useTorStore()
    await next.hydrate()
    expect(next.routeProblem).toBe('storage')
    expect(native.direct).not.toHaveBeenCalled()
    expect(native.call).not.toHaveBeenCalled()
  })

  it('отказ записи не открывает прямой маршрут', async () => {
    const store = useTorStore()
    vi.stubGlobal('localStorage', {
      setItem() {
        throw new Error('write')
      },
    })
    await store.enable()
    expect(native.guard).toHaveBeenCalled()
    expect(store.routeProblem).toBe('storage')
    await store.disable()
    expect(store.routingMode).toBe('failed')
    expect(native.call).not.toHaveBeenCalled()
  })

  it('не продолжает запуск после ошибки guard и не принимает запоздалый Ready', async () => {
    native.guard.mockRejectedValueOnce(new Error('tor_webview'))
    localStorage.setItem('tor:enabled', '1')
    const store = useTorStore()
    await store.hydrate()
    store.applySnapshot({ ...snapshot('ready'), webview_ready: true } as never)
    expect(store.routingMode).toBe('failed')
    expect(store.mediaBypassesTor).toBe(true)
    expect(native.call).not.toHaveBeenCalled()
  })

  it('зависший guard завершает ожидание с ошибкой', async () => {
    vi.useFakeTimers()
    let unblock!: () => void
    native.guard.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        unblock = resolve
      })
    )
    const store = useTorStore()
    const enabling = store.enable()
    expect(store.mediaBypassesTor).toBe(true)
    expect(store.routingMode).toBe('wait')
    await vi.advanceTimersByTimeAsync(8100)
    await enabling
    unblock()
    expect(store.routingMode).toBe('failed')
    expect(native.call).not.toHaveBeenCalled()
  })

  it('без подтверждения WebView снимок Ready не открывает медиа', async () => {
    const store = useTorStore()
    await store.enable()
    store.applySnapshot(snapshot('ready') as never)
    expect(store.routingMode).toBe('failed')
    expect(store.mediaBypassesTor).toBe(true)
  })
})

// appFetch при включённом Tor: ждёт готовности, при failed бросает, при
// выключении во время ожидания тоже бросает — собранный для Tor запрос
// напрямую не уходит (V20).

import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  torFetch: vi.fn(),
  tauriFetch: vi.fn(),
  nativeFetch: vi.fn(),
  native: false,
}))
vi.mock('./request-tor', async (importOriginal) => {
  const orig = await importOriginal<typeof import('./request-tor')>()
  return {
    ...orig,
    torFetch: mocks.torFetch,
    getTauriFetch: async () => mocks.tauriFetch,
  }
})

vi.mock('./request-native', () => ({
  isNativeMatrixRequest: () => mocks.native,
  nativeFetch: mocks.nativeFetch,
}))

import { changeTorRoute } from '@/helpers/tor/route-lifetime'
import { isTorNotReadyError } from '@/helpers/tor/tor-gate'
import { useTorStore } from '@/stores/tor-store'
import { appFetch, matrixFetch } from './fetch-strategies'

describe('appFetch × Tor', () => {
  afterEach(() => vi.unstubAllGlobals())
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('unexpected network')))
    setActivePinia(createPinia())
    mocks.torFetch.mockReset().mockResolvedValue(new Response('tor'))
    mocks.tauriFetch.mockReset().mockResolvedValue(new Response('direct'))
  })

  function torStore(status: 'off' | 'bootstrapping' | 'ready' | 'failed') {
    const store = useTorStore()
    store.available = true
    store.enabled = true
    store.status = status
    return store
  }

  it('Tor выключен — plugin-http/fetch напрямую', async () => {
    const store = useTorStore()
    store.available = true
    store.enabled = false
    const res = await appFetch('https://1.pocketnet.app:8899/rpc/x')
    await expect(res.text()).resolves.toBe('direct')
    expect(mocks.torFetch).not.toHaveBeenCalled()
  })

  it('blocks Matrix login redirects before sending credentials to another server', async () => {
    mocks.tauriFetch.mockResolvedValueOnce(
      new Response('', { status: 307, headers: { Location: 'https://other.invalid' } })
    )
    await expect(
      matrixFetch('https://service.test/_matrix/client/v3/login', { method: 'POST' })
    ).rejects.toThrow('redirect blocked')
    expect(mocks.tauriFetch).toHaveBeenCalledOnce()
    expect(mocks.tauriFetch.mock.calls[0]?.[1]).toMatchObject({
      maxRedirections: 0,
      redirect: 'error',
    })
  })

  it('отменяет /sync при смене режима и дает новый маршрут следующему чтению', async () => {
    const url = 'https://service.test/_matrix/client/v3/sync'
    rejectOnAbort('Request canceled')
    const pending = matrixFetch(url)
    await vi.waitFor(() => expect(mocks.tauriFetch).toHaveBeenCalledOnce())
    changeTorRoute()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    torStore('ready')
    await matrixFetch(url)
    expect(mocks.tauriFetch).toHaveBeenCalledOnce()
    expect(mocks.torFetch).toHaveBeenCalledOnce()
  })

  it('отменяет запрос до отправки при смене режима после выбора маршрута', async () => {
    await expect(
      matrixFetch(
        'https://service.test/_matrix/client/v3/login',
        { method: 'POST' },
        { onRoute: changeTorRoute }
      )
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(mocks.tauriFetch).not.toHaveBeenCalled()
    expect(mocks.torFetch).not.toHaveBeenCalled()
  })

  it('разрешает путь через базовый URL до выбора транспорта', async () => {
    torStore('ready')
    vi.mocked(fetch).mockResolvedValue(new Response('local'))
    await appFetch('/assets/a')
    expect(fetch).toHaveBeenCalledOnce()
    await appFetch('//external.test/a')
    await appFetch(String.raw`\\external.test/a`)
    const base = document.createElement('base')
    base.href = 'https://external.test/'
    document.head.appendChild(base)
    try {
      await appFetch('relative')
      expect(mocks.torFetch).toHaveBeenCalledTimes(3)
      expect(fetch).toHaveBeenCalledOnce()
    } finally {
      base.remove()
    }
  })

  it('Tor ready — torFetch', async () => {
    torStore('ready')
    const res = await appFetch('https://1.pocketnet.app:8899/rpc/x')
    await expect(res.text()).resolves.toBe('tor')
    expect(mocks.tauriFetch).not.toHaveBeenCalled()
  })

  it('бутстрап: запрос ждёт ready и уходит через Tor, а не напрямую', async () => {
    const store = torStore('bootstrapping')
    const p = appFetch('https://1.pocketnet.app:8899/rpc/x')
    await Promise.resolve()
    expect(mocks.tauriFetch).not.toHaveBeenCalled()
    expect(mocks.torFetch).not.toHaveBeenCalled()
    store.status = 'ready'
    await expect((await p).text()).resolves.toBe('tor')
    expect(mocks.tauriFetch).not.toHaveBeenCalled()
  })

  it('бутстрап + abort вызывающего — AbortError, напрямую не идём', async () => {
    torStore('bootstrapping')
    const ctrl = new AbortController()
    const p = appFetch('https://1.pocketnet.app:8899/rpc/x', { signal: ctrl.signal })
    ctrl.abort()
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
    expect(mocks.tauriFetch).not.toHaveBeenCalled()
  })

  it('failed — TorNotReadyError без прямого запроса', async () => {
    torStore('failed')
    const err = await appFetch('https://1.pocketnet.app:8899/rpc/x').catch((e) => e)
    expect(isTorNotReadyError(err)).toBe(true)
    expect(mocks.tauriFetch).not.toHaveBeenCalled()
  })

  it('Tor выключили во время ожидания — ошибка, а не прямой запрос', async () => {
    const store = torStore('off')
    const p = appFetch('https://1.pocketnet.app:8899/rpc/x')
    await new Promise((r) => setTimeout(r, 0)) // запрос уже ждёт Tor
    store.enabled = false
    expect(isTorNotReadyError(await p.catch((e) => e))).toBe(true)
    expect(mocks.tauriFetch).not.toHaveBeenCalled()
    // Следующий запрос — уже без Tor.
    await expect((await appFetch('https://1.pocketnet.app:8899/rpc/x')).text()).resolves.toBe(
      'direct'
    )
  })

  it('перезапуск Tor с новыми мостами: ждавший запрос уходит через Tor', async () => {
    const store = torStore('bootstrapping')
    const p = appFetch('https://1.pocketnet.app:8899/rpc/x')
    store.status = 'off'
    await Promise.resolve()
    store.status = 'starting'
    store.status = 'ready'
    await expect((await p).text()).resolves.toBe('tor')
    expect(mocks.tauriFetch).not.toHaveBeenCalled()
  })

  it('свой предел времени доходит до torFetch', async () => {
    torStore('ready')
    await appFetch(
      'https://matrix.pocketnet.app/_matrix/media/v3/upload',
      { method: 'POST' },
      {
        timeoutMs: 600_000,
      }
    )
    expect(mocks.torFetch.mock.lastCall![2]).toEqual({ timeoutMs: 600_000 })
  })

  /** plugin-http: оборванный запрос отклоняется тем, что дал Rust или JS-часть. */
  function rejectOnAbort(value: unknown) {
    mocks.tauriFetch.mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          // appFetch доходит до плагина не сразу: сигнал мог оборваться раньше.
          if (init?.signal?.aborted) reject(value)
          init?.signal?.addEventListener('abort', () => reject(value))
        })
    )
  }

  it('обрыв, на который plugin-http ответил строкой «Request canceled», — AbortError', async () => {
    rejectOnAbort('Request canceled')
    const ctrl = new AbortController()
    const p = appFetch('https://1.pocketnet.app:8899/rpc/x', { signal: ctrl.signal })
    ctrl.abort()
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('обрыв, на который ответила JS-часть плагина, — тоже AbortError', async () => {
    rejectOnAbort(new Error('Request cancelled'))
    const ctrl = new AbortController()
    const p = appFetch('https://1.pocketnet.app:8899/rpc/x', { signal: ctrl.signal })
    ctrl.abort()
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('обрыв со своей причиной — эта причина, как у fetch браузера', async () => {
    rejectOnAbort('Request canceled')
    const ctrl = new AbortController()
    const reason = new Error('мой таймер')
    const p = appFetch('https://1.pocketnet.app:8899/rpc/x', { signal: ctrl.signal })
    ctrl.abort(reason)
    await expect(p).rejects.toBe(reason)
  })

  it('ошибка без обрыва — как есть', async () => {
    mocks.tauriFetch.mockRejectedValue('error sending request')
    const ctrl = new AbortController()
    await expect(
      appFetch('https://1.pocketnet.app:8899/rpc/x', { signal: ctrl.signal })
    ).rejects.toBe('error sending request')
  })

  it('same-origin всегда через глобальный fetch (dev-proxy)', async () => {
    torStore('bootstrapping')
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('same'))
    const res = await appFetch('/rpc/x')
    await expect(res.text()).resolves.toBe('same')
    spy.mockRestore()
  })
})

// Android: JSON-API чатов — нативным HTTP; под Tor плагин идёт через Tor и
// ждёт его так же, как appFetch.
describe('matrixFetch × Tor на Android', () => {
  const SYNC = 'https://matrix.pocketnet.app/_matrix/client/v3/sync'

  beforeEach(() => {
    setActivePinia(createPinia())
    mocks.native = true
    mocks.torFetch.mockReset()
    mocks.nativeFetch.mockReset().mockResolvedValue(new Response('native'))
  })
  afterEach(() => {
    mocks.native = false
  })

  function torStore(enabled: boolean, status: 'off' | 'bootstrapping' | 'ready' | 'failed') {
    const store = useTorStore()
    store.available = true
    store.enabled = enabled
    store.status = status
    return store
  }

  it('без Tor — сразу нативный запрос', async () => {
    torStore(false, 'off')
    await expect((await matrixFetch(SYNC)).text()).resolves.toBe('native')
  })

  it('Tor подключается — нативный запрос ждёт готовности', async () => {
    const store = torStore(true, 'bootstrapping')
    const p = matrixFetch(SYNC)
    await Promise.resolve()
    expect(mocks.nativeFetch).not.toHaveBeenCalled()
    store.status = 'ready'
    await expect((await p).text()).resolves.toBe('native')
    expect(mocks.torFetch).not.toHaveBeenCalled()
  })

  it('Tor не смог — ошибка, а не запрос', async () => {
    torStore(true, 'failed')
    const err = await matrixFetch(SYNC).catch((e: unknown) => e)
    expect(isTorNotReadyError(err)).toBe(true)
    expect(mocks.nativeFetch).not.toHaveBeenCalled()
  })
})

// Журнал хранит только подсистему и выбор подменного транспорта.
describe.each([false, true])('Tor route matrix (Android=%s)', (android) => {
  afterEach(() => {
    mocks.native = false
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  it('direct -> wait -> ready -> restart -> failed -> ready', async () => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('unexpected network')))
    const tor = useTorStore()
    tor.available = true
    tor.builtin = android
    const log: string[] = []
    const wire = (service: string, via: boolean) => {
      log.push(service + (via ? '/tor' : '/direct'))
      return new Promise<Response>((resolve) => setTimeout(() => resolve(new Response('ok')), 50))
    }
    mocks.tauriFetch.mockImplementation(() => wire('api', false))
    mocks.torFetch.mockImplementation(() => wire('api', true))
    mocks.native = android
    mocks.nativeFetch.mockImplementation((_input, _init, via) => wire('matrix', via))
    const read = () =>
      Promise.all([
        appFetch('https://node.test/read'),
        matrixFetch('https://chat.test/_matrix/client/v3/sync'),
      ])
    const first = read()
    await vi.advanceTimersByTimeAsync(60)
    await first
    expect(log.sort()).toEqual(['api/direct', android ? 'matrix/direct' : 'api/direct'])
    log.length = 0
    tor.beginChange()
    tor.enabled = true
    tor.status = 'bootstrapping'
    tor.routePending = false
    const pending = read()
    await vi.advanceTimersByTimeAsync(90000)
    expect(log).toEqual([])
    tor.status = 'ready'
    await vi.advanceTimersByTimeAsync(60)
    await pending
    tor.beginChange()
    tor.status = 'failed'
    tor.routePending = false
    await expect(read()).rejects.toMatchObject({ name: 'TorNotReadyError' })
    tor.status = 'ready'
    const resumed = read()
    await vi.advanceTimersByTimeAsync(60)
    await resumed
    expect(log.sort()).toEqual(
      android ? ['api/tor', 'api/tor', 'matrix/tor', 'matrix/tor'] : Array(4).fill('api/tor')
    )
    expect(fetch).not.toHaveBeenCalled()
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActionRegistry } from './registry'
import { ACCOUNT_ACTIONS } from './account'
import {
  TEST_APP,
  makeMockHost,
  setupTestPinia,
  makeResolver,
  FAKE_SIGNATURE,
} from './__test-helpers'

function setup(hostOverrides = {}, resolverOpts = {}) {
  const host = makeMockHost(hostOverrides)
  const resolver = makeResolver(resolverOpts)
  const reg = new ActionRegistry({ host, resolver, actions: ACCOUNT_ACTIONS })
  return { reg, host, resolver }
}

describe('account action', () => {
  beforeEach(() => {
    setupTestPinia()
  })

  it('returns address + signature + status', async () => {
    const { reg, host } = setup()
    const r = (await reg.execute('account', TEST_APP, {}, new AbortController().signal)) as {
      address: string
      signature: typeof FAKE_SIGNATURE
      status: unknown
    }

    expect(r.address).toBe('PQ8AiCHJaTZAThr2TnpkQYDyVd1Hidq4PM')
    expect(r.signature).toEqual(FAKE_SIGNATURE)
    expect(host.signApiMessage).toHaveBeenCalledWith('test.app')
    expect(host.getCurrentAccountStatus).toHaveBeenCalledOnce()
  })

  it('requires authorization', async () => {
    const { reg } = setup({ isUserAuthenticated: () => false })
    await expect(
      reg.execute('account', TEST_APP, {}, new AbortController().signal)
    ).rejects.toThrow(/required_authorization/)
  })

  it('requires account permission (denied → permission_denied)', async () => {
    const { reg } = setup({}, { auto: false })
    await expect(
      reg.execute('account', TEST_APP, {}, new AbortController().signal)
    ).rejects.toThrow(/permission_denied/)
  })

  it('throws not_authenticated if signing returns null', async () => {
    const { reg } = setup({ getUserAddress: () => null })
    await expect(
      reg.execute('account', TEST_APP, {}, new AbortController().signal)
    ).rejects.toThrow(/not_authenticated/)
  })
})

describe('sign action', () => {
  beforeEach(() => {
    setupTestPinia()
  })

  it('signs <manifest.id> when no string param', async () => {
    const { reg, host } = setup()
    const r = await reg.execute('sign', TEST_APP, {}, new AbortController().signal)
    expect(r).toEqual(FAKE_SIGNATURE)
    expect(host.signApiMessage).toHaveBeenCalledWith('test.app')
  })

  it('signs <string>/<manifest.id> when string param given', async () => {
    const { reg, host } = setup()
    await reg.execute(
      'sign',
      TEST_APP,
      { string: 'login-challenge-42' },
      new AbortController().signal
    )
    expect(host.signApiMessage).toHaveBeenCalledWith('login-challenge-42/test.app')
  })

  it('throws not_authenticated when signing impossible', async () => {
    const { reg } = setup({ signApiMessage: vi.fn(() => null) })
    await expect(reg.execute('sign', TEST_APP, {}, new AbortController().signal)).rejects.toThrow(
      /not_authenticated/
    )
  })
})

describe('zaddress action', () => {
  beforeEach(() => {
    setupTestPinia()
  })

  it('возвращает детерминированный адрес из списка кошельков по hash(manifest.id)', async () => {
    const ads = ['Pwallet0', 'Pwallet1', 'Pwallet2']
    const { reg } = setup({ getUserWalletAddresses: () => ads })
    const r = await reg.execute('zaddress', TEST_APP, {}, new AbortController().signal)
    // 1:1 с legacy strToNumHash(manifest.id, ads.length - 1): индекс из [0, len-1).
    expect(ads).toContain(r)
    // Детерминизм: повторный вызов с тем же manifest.id даёт тот же адрес.
    const r2 = await reg.execute('zaddress', TEST_APP, {}, new AbortController().signal)
    expect(r2).toBe(r)
  })

  it('throws broken:zaddresses если список кошельков пуст', async () => {
    const { reg } = setup({ getUserWalletAddresses: () => [] })
    await expect(
      reg.execute('zaddress', TEST_APP, {}, new AbortController().signal)
    ).rejects.toThrow(/broken:zaddresses/)
  })

  it('still requires authorization (gate before resolve)', async () => {
    const { reg } = setup({ isUserAuthenticated: () => false })
    await expect(
      reg.execute('zaddress', TEST_APP, {}, new AbortController().signal)
    ).rejects.toThrow(/required_authorization/)
  })
})

describe('authFetch action', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    setupTestPinia()
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('POSTs JSON with signature appended to body', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ result: 'ok' }) })
    const { reg } = setup()
    const r = await reg.execute(
      'authFetch',
      TEST_APP,
      { url: 'https://api.miniapp.com/me', data: { hello: 'world' } },
      new AbortController().signal
    )

    expect(r).toEqual({ result: 'ok' })
    expect(fetchMock).toHaveBeenCalledOnce()
    const firstCall = fetchMock.mock.calls[0]!
    const [url, init] = firstCall as [string, RequestInit]
    expect(url).toBe('https://api.miniapp.com/me')
    expect(init.method).toBe('POST')
    const sentBody = JSON.parse(init.body as string)
    expect(sentBody.hello).toBe('world')
    expect(sentBody.signature).toEqual(FAKE_SIGNATURE)
  })

  it('uses new signature format', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
    const { reg, host } = setup()
    await reg.execute(
      'authFetch',
      TEST_APP,
      { url: 'https://api.miniapp.com/x' },
      new AbortController().signal
    )
    expect(host.signApiMessage).toHaveBeenCalledWith('test.app')
  })

  // S50: старый формат подписывает голый nonce — то же, что принимает
  // авторизация прокси. Приложение не должно иметь возможности его попросить.
  it('ignores useOldFormat from the app payload', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
    const { reg, host } = setup()
    await reg.execute(
      'authFetch',
      TEST_APP,
      { url: 'https://api.miniapp.com/x', useOldFormat: true },
      new AbortController().signal
    )
    expect(host.signApiMessage).toHaveBeenCalledWith('test.app')
  })

  it('throws on non-2xx response', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) })
    const { reg } = setup()
    await expect(
      reg.execute(
        'authFetch',
        TEST_APP,
        { url: 'https://api.miniapp.com/x' },
        new AbortController().signal
      )
    ).rejects.toThrow(/authFetch_http_403/)
  })

  it('rejects non-http(s) url at schema validation', async () => {
    const { reg } = setup()
    await expect(
      reg.execute(
        'authFetch',
        TEST_APP,
        { url: 'javascript:alert(1)' },
        new AbortController().signal
      )
    ).rejects.toThrow(/invalid_params/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('passes abort signal to fetch', async () => {
    const ctrl = new AbortController()
    fetchMock.mockImplementation(async (_url, init) => {
      // appFetch объединяет отмену RPC и смену маршрута.
      expect(init.signal.aborted).toBe(false)
      ctrl.abort()
      expect(init.signal.aborted).toBe(true)
      return { ok: true, json: async () => ({}) }
    })
    const { reg } = setup()
    await expect(
      reg.execute('authFetch', TEST_APP, { url: 'https://api.miniapp.com/x' }, ctrl.signal)
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  // V25: loopback/приватные/http — запрещены даже без allowlist, редиректы не следуем.
  it('rejects loopback, private and http targets before any network call (V25)', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
    const { reg } = setup()
    for (const url of [
      'https://127.0.0.1:8080/x',
      'https://localhost/x',
      'https://192.168.1.5/x',
      'https://169.254.169.254/latest/meta-data',
      'http://api.miniapp.com/x',
    ]) {
      await expect(
        reg.execute('authFetch', TEST_APP, { url }, new AbortController().signal),
        url
      ).rejects.toThrow(/authFetch_forbidden_host/)
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not follow redirects: 3xx → authFetch_redirect_not_followed (V25)', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 302, json: async () => ({}) })
    const { reg } = setup()
    await expect(
      reg.execute(
        'authFetch',
        TEST_APP,
        { url: 'https://api.miniapp.com/x' },
        new AbortController().signal
      )
    ).rejects.toThrow(/authFetch_redirect_not_followed/)
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit & { maxRedirections?: number }]
    expect(init.redirect).toBe('manual')
    expect(init.maxRedirections).toBe(0)
  })

  // P1-8: если манифест объявил fetchHosts — authFetch обязан бить только по ним.
  it('enforces manifest fetchHosts allowlist when declared', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
    const { reg } = setup()
    const appWithHosts = {
      ...TEST_APP,
      manifest: { ...TEST_APP.manifest, fetchHosts: ['https://allowed.example.com'] },
    }

    // Разрешённый origin — проходит.
    await reg.execute(
      'authFetch',
      appWithHosts,
      { url: 'https://allowed.example.com/x' },
      new AbortController().signal
    )
    expect(fetchMock).toHaveBeenCalledOnce()

    // Чужой origin — отклоняется ДО сетевого вызова.
    fetchMock.mockClear()
    await expect(
      reg.execute(
        'authFetch',
        appWithHosts,
        { url: 'https://evil.example.com/x' },
        new AbortController().signal
      )
    ).rejects.toThrow(/authFetch_forbidden_host/)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

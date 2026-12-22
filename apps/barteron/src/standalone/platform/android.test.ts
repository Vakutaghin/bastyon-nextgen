import { requestGeolocation } from '@nextgen/barteron/ui'
import { connect, nativeDialog } from '../../connect'
import { App } from '@capacitor/app'
import { Share } from '@capacitor/share'
import { describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { bastyonAppLink } from '@nextgen/barteron/identity'

import { createStandaloneSdk } from '..'
import { installAndroidBack } from './android'

vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }))
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(), minimizeApp: vi.fn() } }))

describe('Android', () => {
  it('starts standalone, opens local sign-in and shares only the public link', async () => {
    vi.stubEnv('MODE', 'capacitor')
    const createMock = vi.fn()
    const loadScript = vi.fn()
    const result = await connect({
      sdkHost: 'example.org',
      allowMock: true,
      createMock,
      loadScript,
    })
    if (result.status !== 'ready') throw new Error('missing sdk')
    expect(result.mode).toBe('standalone')
    expect(result.appinfo.device).toBe('android')
    expect(createMock).not.toHaveBeenCalled()
    expect(loadScript).not.toHaveBeenCalled()
    const { sdk } = result
    const login = sdk.helpers.registration()
    expect(nativeDialog.value?.open.value).toBe(true)
    nativeDialog.value?.close()
    await login
    await sdk.helpers.share({ path: '/barter/example', text: 'private' })
    expect(Share.share).toHaveBeenCalledWith({ url: bastyonAppLink('/barter/example') })
    vi.mocked(Share.share).mockRejectedValueOnce(new Error('Share canceled'))
    await expect(sdk.helpers.share({ path: '/barter/example' })).resolves.toBeUndefined()
    vi.mocked(Share.share).mockRejectedValueOnce(new Error('Unavailable'))
    await expect(sdk.helpers.share({ path: '/barter/example' })).rejects.toThrow('Unavailable')
    await expect(sdk.openExternalLink('javascript:alert(1)')).rejects.toThrow('unsupported_url')
  })

  it('asks the WebView for a single fix only on explicit request', async () => {
    vi.stubEnv('MODE', 'capacitor')
    const sdk = createStandaloneSdk()
    const locate = vi.fn((success) => success({ coords: { latitude: 42, longitude: 44 } }))
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: locate } })
    expect(await requestGeolocation(sdk, false)).toEqual({ status: 'denied' })
    expect(locate).not.toHaveBeenCalled()
    expect(await requestGeolocation(sdk, true)).toEqual({ status: 'ok', point: [42, 44] })
    expect(locate).toHaveBeenCalledTimes(1)
    expect(await requestGeolocation(sdk, false)).toEqual({ status: 'denied' })
  })

  it.each([
    [1, 'denied'],
    [2, 'failed'],
    [3, 'timeout'],
  ] as const)('distinguishes geolocation code %s', async (code, status) => {
    vi.stubEnv('MODE', 'capacitor')
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (_: unknown, fail: (e: unknown) => void) => fail({ code }),
      },
    })
    expect((await requestGeolocation(createStandaloneSdk(), true)).status).toBe(status)
  })

  it('handles Back in the top dialog, then history, then minimizes at home', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', name: 'home', component: {} }],
    })
    await router.push('/')
    const back = vi.spyOn(router, 'back').mockImplementation(() => {})
    await installAndroidBack(router)
    const callback = vi.mocked(App.addListener).mock.calls[0]![1] as (e: {
      canGoBack: boolean
    }) => void
    const outer = document.createElement('div')
    outer.setAttribute('role', 'dialog')
    const inner = outer.cloneNode() as HTMLElement
    const close = vi.fn()
    inner.addEventListener('keydown', close)
    document.body.append(outer, inner)
    try {
      callback({ canGoBack: true })
      expect(close).toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }))
      expect(back).not.toHaveBeenCalled()
    } finally {
      inner.remove()
      outer.remove()
    }
    callback({ canGoBack: true })
    expect(back).toHaveBeenCalledOnce()
    callback({ canGoBack: false })
    expect(App.minimizeApp).toHaveBeenCalledOnce()
  })
})

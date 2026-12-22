import { describe, it, vi, expect } from 'vitest'

type MerchantMocks = Record<
  'openPaymentModal' | 'notifyMerchant' | 'openExternal' | 'appFetch' | 'toastWarning',
  ReturnType<typeof vi.fn>
>
export function merchantScenarios(
  mocks: MerchantMocks,
  makeHost: () => Promise<{
    host: Pick<import('./host-context').HostContext, 'openExternalPayment'>
  }>,
  ME: string,
  TX: string
) {
  describe('оплата по ссылке магазина', () => {
    /** Хэш ссылки, как его собирает SDK (`PaymentHash.makeURLHash`): JSON → hex. */
    function extHash(params: Record<string, unknown>): string {
      const json = JSON.stringify(params)
      let out = ''
      for (let i = 0; i < json.length; i++) out += json.charCodeAt(i).toString(16).padStart(2, '0')
      return '_' + out
    }
    const SHOP = 'PUUAaAByj6BEey5CSYxJoGXr1KishVyC3A'
    const link = { a: 'p', ad: SHOP, v: 2, c: 'https://shop.test/paid', h: '42' }

    it('после перевода магазину сообщают через сетевой слой приложения, с адресом плательщика', async () => {
      mocks.openPaymentModal.mockResolvedValue({ transaction: TX, completed: true, contacts: {} })
      mocks.notifyMerchant.mockImplementation(
        async (
          _p: unknown,
          _tx: string,
          _c: unknown,
          _a: unknown,
          io: { fetch: typeof fetch; openExternal: (u: string) => Promise<void> }
        ) => {
          await io.fetch('https://shop.test/paid', { method: 'POST' })
          await io.openExternal('https://shop.test/thanks')
        }
      )
      const { host } = await makeHost()

      await expect(host.openExternalPayment(extHash(link), 'Shop', 'shop.app')).resolves.toBe(
        'application:ext:opened'
      )
      await vi.waitFor(() => expect(mocks.openExternal).toHaveBeenCalled())
      expect(mocks.notifyMerchant).toHaveBeenCalledWith(
        expect.objectContaining({ address: SHOP, value: 2 }),
        TX,
        {},
        ME,
        expect.any(Object)
      )
      // appFetch, а не голый fetch: в Tauri запрос магазину идёт через Tor.
      expect(mocks.appFetch).toHaveBeenCalledWith('https://shop.test/paid', { method: 'POST' })
      expect(mocks.openExternal).toHaveBeenCalledWith('https://shop.test/thanks')
      expect(mocks.toastWarning).not.toHaveBeenCalled()
    })

    it('магазин не ответил — человек видит предупреждение (деньги уже ушли)', async () => {
      mocks.openPaymentModal.mockResolvedValue({ transaction: TX, completed: true })
      mocks.notifyMerchant.mockRejectedValue(new Error('merchant_http_500'))
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      const { host } = await makeHost()

      await host.openExternalPayment(extHash(link), 'Shop', 'shop.app')
      await vi.waitFor(() =>
        expect(mocks.toastWarning).toHaveBeenCalledWith({ message: 'miniapps.extMerchantFailed' })
      )
    })
  })
}

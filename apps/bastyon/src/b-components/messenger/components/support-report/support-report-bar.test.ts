// Сведения для поддержки: предпросмотр и отправка одного вложения.
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18n, setI18nLocale } from '@/i18n'

const mocks = vi.hoisted(() => ({
  sendFile: vi.fn(),
  sendMessage: vi.fn(),
  partner: vi.fn(),
  collect: vi.fn(),
}))

vi.mock('@/features/messenger/store', () => ({
  useMessengerStore: () => ({
    activeChatId: '!support:host',
    getDirectPartnerAddress: mocks.partner,
    sendFile: mocks.sendFile,
    sendMessage: mocks.sendMessage,
  }),
}))
vi.mock('@/features/messenger/lib/support-account', () => ({
  supportAddress: { value: 'PSupport' },
}))
vi.mock('@/features/messenger/lib/support-report-data', () => ({
  collectSupportReport: mocks.collect,
  reportJson: (data: unknown) => JSON.stringify(data, null, 2),
}))

import SupportReportBar from './support-report-bar.vue'

let wrapper: VueWrapper | null = null

const body = (): string => document.body.textContent?.replace(/\s+/g, ' ') ?? ''
const button = (text: string): HTMLButtonElement | undefined =>
  [...document.body.querySelectorAll('button')].find(
    (b) => b.textContent?.replace(/\s+/g, ' ').trim() === text
  )

async function openConsent(): Promise<void> {
  wrapper = mount(SupportReportBar, {
    props: { chatId: '!support:host' },
    attachTo: document.body,
    global: { plugins: [i18n], provide: { theme: {} } },
  })
  await wrapper.find('button').trigger('click')
  await flushPromises()
}

beforeAll(() => setI18nLocale('ru'))

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mocks.sendFile.mockResolvedValue(undefined)
  mocks.partner.mockReturnValue('PSupport')
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

describe('сведения о приложении для поддержки', () => {
  it('окно говорит, что уйдёт и чего не будет, и показывает сами сведения', async () => {
    mocks.collect.mockResolvedValue({ app: { version: '0.9.5' } })
    await openConsent()
    expect(body()).toContain('Отправить сведения о приложении?')
    expect(body()).toContain('фраза восстановления')
    expect(body()).toContain('"version": "0.9.5"')
    expect(mocks.sendMessage).not.toHaveBeenCalled()
    expect(mocks.sendFile).not.toHaveBeenCalled()
  })

  it.each([1, 900])(
    'отправляет один файл с точным содержимым предпросмотра (%i ошибок)',
    async (count) => {
      const errors = Array.from({ length: count }, (_, i) => ({
        message: `ошибка ${i} `.repeat(20),
      }))
      mocks.collect.mockResolvedValue({ errors })
      await openConsent()
      const preview = document.querySelector('pre')!.textContent
      expect(preview).toBe(JSON.stringify({ errors }, null, 2))
      expect(body()).toContain('один JSON-файл')
      const send = button('Отправить')!
      send.click()
      send.click()
      await flushPromises()
      expect(mocks.sendFile).toHaveBeenCalledTimes(1)
      expect(mocks.sendMessage).not.toHaveBeenCalled()
      const [room, file, meta] = mocks.sendFile.mock.calls[0] as [string, File, unknown]
      expect(room).toBe('!support:host')
      expect(meta).toEqual({ directOnly: true })
      expect(file.name).toMatch(/^bastyon-report-[0-9TZ-]+\.json$/)
      expect(file.type).toBe('application/json')
      expect(await file.text()).toBe(preview)
    }
  )

  it('при смене собеседника после предпросмотра отправки нет', async () => {
    mocks.collect.mockResolvedValue({ app: {} })
    await openConsent()
    mocks.partner.mockReturnValue('POther')
    button('Отправить')!.click()
    await flushPromises()
    expect(mocks.sendFile).not.toHaveBeenCalled()
    expect(mocks.sendMessage).not.toHaveBeenCalled()
  })

  it('«Отмена» ничего не отправляет', async () => {
    mocks.collect.mockResolvedValue({ app: {} })
    await openConsent()
    button('Отмена')!.click()
    expect(mocks.sendFile).not.toHaveBeenCalled()
    await flushPromises()
    expect(mocks.sendMessage).not.toHaveBeenCalled()
  })
})

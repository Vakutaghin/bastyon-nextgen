// Окно появляется при каждом запуске; галка «Пропустить эту версию» действует,
// когда его закрывают. «Перейти к загрузке»: окно закрывается и открывает страницу релиза в
// браузере; не открылось — ссылка в буфере и на экране. На компьютере и на
// Android вместо неё «Обновить»: обновление ставится само, с прогрессом; не
// вышло — страница. На Android ставит системный установщик: его можно закрыть
// или не дать разрешение — тогда «Обновить» остаётся.

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18n, setI18nLocale } from '@/i18n'

const URL = 'https://github.com/Vakutaghin/bastyon-nextgen/releases/tag/v0.9.3'

const mocks = vi.hoisted(() => ({
  openReleasePage: vi.fn(),
  close: vi.fn(),
  skipped: false,
  copyText: vi.fn(),
  toastError: vi.fn(),
  install: vi.fn(),
  canInstall: false,
  withConfirmation: false,
  state: null as null | {
    installing: { value: boolean }
    installProgress: { value: unknown }
    installFailed: { value: boolean }
    installNotice: { value: string | null }
  },
}))

vi.mock('@/composables/use-app-update', async () => {
  const { ref } = await import('vue')
  const installing = ref(false)
  const installProgress = ref<unknown>(null)
  const installFailed = ref(false)
  const installNotice = ref<string | null>(null)
  mocks.state = { installing, installProgress, installFailed, installNotice }
  return {
    useAppUpdate: () => ({
      available: ref({ tag: 'v0.9.3', pageUrl: URL, publishedAt: '2026-09-30T19:00:45Z' }),
      shouldPrompt: ref(true),
      currentVersion: '0.9.2',
      maybeCheck: vi.fn(),
      close: mocks.close,
      skipped: ref(mocks.skipped),
      openReleasePage: mocks.openReleasePage,
      canInstall: ref(mocks.canInstall),
      installsWithConfirmation: mocks.withConfirmation,
      installing,
      installProgress,
      installFailed,
      installNotice,
      install: mocks.install,
    }),
  }
})
vi.mock('@/helpers/common/clipboard', () => ({ copyText: mocks.copyText }))
vi.mock('@/services/toast/app-toast', () => ({ appToast: { error: mocks.toastError } }))

import UpdateModal from './update-modal.vue'
import { UI } from '@/components/testing/ui-selectors'

let wrapper: VueWrapper | null = null

const button = (text: string): HTMLButtonElement | undefined =>
  [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)

async function open(): Promise<void> {
  wrapper = mount(UpdateModal, { attachTo: document.body, global: { plugins: [i18n] } })
  await flushPromises()
}

async function download(): Promise<void> {
  await open()
  button('Перейти к загрузке')!.click()
  await flushPromises()
}

describe('UpdateModal — «Перейти к загрузке»', () => {
  beforeAll(async () => {
    await setI18nLocale('ru')
  })
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.canInstall = false
    mocks.withConfirmation = false
    mocks.skipped = false
    mocks.state!.installNotice.value = null
    mocks.state!.installing.value = false
    mocks.state!.installProgress.value = null
    mocks.state!.installFailed.value = false
  })
  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    document.body.innerHTML = ''
  })

  it('браузер открылся — окно закрыто, больше ничего', async () => {
    mocks.openReleasePage.mockResolvedValue(true)
    await download()
    expect(mocks.close).toHaveBeenCalledWith(false)
    expect(mocks.copyText).not.toHaveBeenCalled()
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('не открылся — ссылка в буфере обмена и в сообщении', async () => {
    mocks.openReleasePage.mockResolvedValue(false)
    mocks.copyText.mockResolvedValue(true)
    await download()
    expect(mocks.copyText).toHaveBeenCalledWith(URL)
    const { message } = mocks.toastError.mock.lastCall![0] as { message: string }
    expect(message).toContain('скопирована')
    expect(message).toContain(URL)
  })

  it('и в буфер не вышло — ссылка в сообщении, открыть её вручную', async () => {
    mocks.openReleasePage.mockResolvedValue(false)
    mocks.copyText.mockResolvedValue(false)
    await download()
    const { message } = mocks.toastError.mock.lastCall![0] as { message: string }
    expect(message).toContain('вручную')
    expect(message).toContain(URL)
  })

  describe('«Пропустить эту версию» — галкой', () => {
    const checkbox = (): HTMLInputElement =>
      document.body.querySelector<HTMLInputElement>('input[type="checkbox"]')!

    it('без галки «Позже» напомнит при следующем запуске', async () => {
      await open()
      expect(checkbox().checked).toBe(false)
      button('Позже')!.click()
      await flushPromises()
      expect(mocks.close).toHaveBeenCalledWith(false)
    })

    it('с галкой кнопка — «Закрыть», и версию больше не предлагают', async () => {
      await open()
      checkbox().click()
      await flushPromises()
      expect(button('Позже')).toBeUndefined()
      button('Закрыть')!.click()
      await flushPromises()
      expect(mocks.close).toHaveBeenCalledWith(true)
    })

    it('крестик тоже закрывает по галке', async () => {
      await open()
      checkbox().click()
      await flushPromises()
      document.body.querySelector<HTMLButtonElement>(UI.modalClose)!.click()
      await flushPromises()
      expect(mocks.close).toHaveBeenCalledWith(true)
    })

    it('версию уже пропускали (открыли кнопкой у номера) — галка стоит', async () => {
      mocks.skipped = true
      await open()
      expect(checkbox().checked).toBe(true)
    })
  })

  describe('на компьютере обновление ставится само', () => {
    beforeEach(() => {
      mocks.canInstall = true
    })

    it('«Обновить» ставит обновление, страница релиза не нужна', async () => {
      await open()
      expect(document.body.textContent).toContain('скачает новую версию')
      expect(button('Перейти к загрузке')).toBeUndefined()
      button('Обновить')!.click()
      await flushPromises()
      expect(mocks.install).toHaveBeenCalledTimes(1)
      expect(mocks.openReleasePage).not.toHaveBeenCalled()
    })

    it('пока ставится — прогресс, кнопки неактивны, окно не закрыть', async () => {
      mocks.state!.installing.value = true
      mocks.state!.installProgress.value = { phase: 'download', fraction: 0.42 }
      await open()
      expect(document.body.textContent).toMatch(/Скачиваю обновление: 42\s?%/)
      expect(button('Обновить')!.disabled).toBe(true)
      expect(button('Позже')!.disabled).toBe(true)
      expect(document.body.querySelector(UI.modalClose)).toBeNull()

      mocks.state!.installProgress.value = { phase: 'install', fraction: 1 }
      await flushPromises()
      expect(document.body.textContent).toContain('перезапускаю')
    })

    it('само не вышло — объяснение и страница релиза', async () => {
      mocks.state!.installFailed.value = true
      await open()
      expect(document.body.textContent).toContain('само не получилось')
      expect(button('Обновить')).toBeUndefined()
      expect(button('Перейти к загрузке')).toBeDefined()
    })
  })

  describe('на Android ставит системный установщик', () => {
    beforeEach(() => {
      mocks.canInstall = true
      mocks.withConfirmation = true
    })

    it('«Обновить» вместо страницы; подсказка — про подтверждение Android', async () => {
      await open()
      expect(document.body.textContent).toContain('Android попросит подтвердить')
      expect(button('Перейти к загрузке')).toBeUndefined()
      button('Обновить')!.click()
      await flushPromises()
      expect(mocks.install).toHaveBeenCalledTimes(1)
    })

    it('скачано — ждём подтверждения в окне Android', async () => {
      mocks.state!.installing.value = true
      mocks.state!.installProgress.value = { phase: 'install', fraction: 1 }
      await open()
      expect(document.body.textContent).toContain('Подтвердите установку')
      expect(document.body.textContent).not.toContain('перезапускаю')
    })

    it('установщик закрыли или не дали разрешение — «Обновить» остаётся', async () => {
      mocks.state!.installNotice.value = 'dismissed'
      await open()
      expect(document.body.textContent).toContain('не установлено')
      expect(button('Обновить')!.disabled).toBe(false)

      mocks.state!.installNotice.value = 'permission'
      await flushPromises()
      expect(document.body.textContent).toContain('из этого источника')
      expect(button('Обновить')!.disabled).toBe(false)
    })
  })
})

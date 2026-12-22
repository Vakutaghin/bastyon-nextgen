import { expect, type Page } from '@playwright/test'
import { ME } from './mock-album'
import { useMockNode, type MockNodeData } from './mock-node'

export const designs = ['Classic', 'Orbit'] as const
export type Design = (typeof designs)[number]

export async function prepareDesign(
  page: Page,
  design: Design,
  data: MockNodeData,
  locale = 'ru',
  full = process.env.E2E_ORBIT_CLIENT === '1'
) {
  if (full && design === 'Orbit') {
    // Запуск основного клиента без предустановки Classic из playwright.config.
    // Не переопределяем выбор при последующих переходах и перезагрузках.
    const state = await page.context().storageState({ indexedDB: true })
    for (const origin of state.origins) {
      origin.localStorage = origin.localStorage.filter((item) => item.name !== 'bastyon_design')
    }
    await page.context().setStorageState(state)
  }
  const entry = !full && design === 'Orbit' ? '/src/designs/orbit/feed.html#' : ''
  await page.addInitScript((language) => localStorage.setItem('bastyon_locale', language), locale)
  await useMockNode(page, data)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addLocatorHandler(
    page.getByRole('button', { name: 'Понятно', exact: true }),
    async (button) => button.click()
  )
  return {
    async visit(path: string, timeout = 30000) {
      await page.goto(entry + path)
      await expect(page.locator('#app > *').first()).toBeAttached({ timeout })
    },
    async fits() {
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
        .toBeLessThanOrEqual(1)
      expect(errors).toEqual([])
    },
  }
}

export async function goTo(page: Page, path: string): Promise<void> {
  await page.evaluate((to) => {
    const el = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: { globalProperties: { $router: { push: (p: string) => Promise<unknown> } } }
      }
    }
    return el.__vue_app__.config.globalProperties.$router.push(to)
  }, path)
}

// Оба клиента получают одну и ту же тестовую пару из открытого вектора BIP39.
// Вызывать после prepareDesign, когда уже включена подмена ноды.
export async function signInTestUser(page: Page, profile = ME) {
  await page.evaluate(async (profile) => {
    const keys = await import('/src/blockchain/core/keys/key-generator.ts')
    const keyPair = keys.generateKeyPairFromMnemonic('abandon '.repeat(11) + 'about')
    const app = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: {
          globalProperties: { $pinia: { _s: Map<string, { $patch: (value: unknown) => void }> } }
        }
      }
    }
    app.__vue_app__.config.globalProperties.$pinia._s.get('auth')!.$patch({
      address: profile.address,
      keyPair,
      authState: 'authenticated',
      isAuthenticated: true,
      userProfile: profile,
    })
  }, profile)
}

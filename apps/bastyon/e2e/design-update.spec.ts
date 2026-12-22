import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { goTo } from './support/designs'
import { useMockNode } from './support/mock-node'

// Сценарий для двух production-сборок. Один origin нужен для настоящего
// обновления service worker, общей базы, сейфа и локальных настроек.
const previous = process.env.E2E_DESIGN_PREVIOUS
test.use({ storageState: { cookies: [], origins: [] } })

test('Обновление PWA с Classic и откат сохраняют аккаунт, настройки и черновик', async ({
  page,
  browserName,
}) => {
  test.skip(!previous || browserName !== 'chromium', 'Нужны Chromium и прежняя сборка')
  test.setTimeout(180000)
  const { preview } = await import('vite')
  const host = '127.0.0.1'
  const serve = (dir: string, port: number) =>
    preview({
      configFile: false,
      build: { outDir: resolve(dir) },
      preview: { port, host, strictPort: true },
    })
  let server = await serve(previous!, 0)
  try {
    const address = server.httpServer.address()
    if (!address || typeof address === 'string') throw new Error('Нет порта preview')
    const { port } = address
    const url = 'http://' + host + ':' + port + '/limits?via=upgrade#test'
    const user = { name: 'test_reader', address: 'PBXC5v3VYuYMCT5nQKNd1VJp2oMqccKtPy' }
    await useMockNode(page, { profiles: [user], posts: [] })
    await page.addInitScript(() => {
      if (sessionStorage.seeded) return
      sessionStorage.seeded = '1'
      localStorage.bastyon_locale = 'ru'
      localStorage.bastyon_theme = 'dark'
      localStorage.bastyon_page_width = 'limited'
    })
    await page.addLocatorHandler(
      page.getByRole('button', { name: 'Понятно', exact: true }),
      async (button) => button.click()
    )
    const html = page.locator('html')
    const editor = page.locator('textarea[aria-label]:visible').first()
    const login = page.getByRole('dialog', { name: 'Вход в аккаунт' })
    const draft = 'Тест обновления'
    const edited = draft + ' после правки'
    async function check(orbit: boolean) {
      await expect(page.getByText(user.name, { exact: true }).first()).toBeVisible({
        timeout: 30000,
      })
      await expect(page).toHaveURL(url)
      expect(await html.getAttribute('data-design')).toBe(orbit ? 'orbit' : null)
      await expect(html).toHaveAttribute('data-theme', 'dark')
      await expect(html).toHaveAttribute('data-page-width', 'limited')
      expect(await page.evaluate(() => localStorage.getItem('bastyon_design'))).toBeNull()
      expect(await page.evaluate(() => localStorage.BST_USER_ADDRESS)).toBe(user.address)
      await expect(login).toHaveCount(0)
      await goTo(page, '/compose')
      await expect(editor).toBeVisible({ timeout: 15000 })
    }
    async function write(text: string) {
      await editor.fill(text)
      await expect
        .poll(() =>
          page.evaluate(() => localStorage['bastyon_post_draft:' + localStorage.BST_USER_ADDRESS])
        )
        .toBe(text)
    }
    async function upgrade(dir: string) {
      await goTo(page, '/limits?via=upgrade#test')
      await expect(page).toHaveURL(url)
      await server.close()
      server = await serve(dir, port)
      await page.evaluate(async () => {
        const sw = navigator.serviceWorker
        const reg = await sw.ready
        const changed = new Promise<void>((done) =>
          sw.addEventListener('controllerchange', () => done(), { once: true })
        )
        await reg.update()
        await changed
      })
      await page.reload()
    }
    await page.goto(url)
    await login.locator('input[type=password]').fill('abandon '.repeat(11) + 'about')
    await login.getByRole('button', { name: 'Войти', exact: true }).click()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await check(false)
    await write(draft)
    await upgrade('dist')
    await check(true)
    await expect(editor).toHaveValue(draft)
    await write(edited)
    await upgrade(previous!)
    await check(false)
    await expect(editor).toHaveValue(edited)
  } finally {
    await server.close()
  }
})

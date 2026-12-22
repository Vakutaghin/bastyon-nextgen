import { test, expect, type Page } from '@playwright/test'
import { designs, prepareDesign, signInTestUser } from './support/designs'

const button = (page: Page, name: string) =>
  page.getByRole('button', { name: 'Перейти на дизайн ' + name })
const confirm = (page: Page) => page.getByRole('button', { name: 'Переключить', exact: true })
const changes = (page: Page) => page.getByText(/Сохраните изменения/).first()
const key = 'bastyon_design'

test('Дизайн и авторизация сохраняются после перехода в обе стороны и перезапуска', async ({
  page,
}) => {
  test.setTimeout(105000)
  // Публичный вектор BIP39, только подменная нода.
  const account = { address: 'PBXC5v3VYuYMCT5nQKNd1VJp2oMqccKtPy', name: 'test_reader' }
  const app = await prepareDesign(page, 'Classic', { profiles: [account], posts: [] })
  await page.addInitScript(() => {
    if (localStorage.bastyon_page_width) return
    localStorage.bastyon_page_width = 'limited'
    localStorage.bastyon_theme = 'dark'
  })
  const path = '/limits?from=header&tab=activity#results'
  await app.visit(path)
  const login = page.getByRole('dialog', { name: 'Вход в аккаунт' })
  await login.locator('input[type=password]').fill('abandon '.repeat(11) + 'about')
  await login.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page).toHaveURL((url) => url.pathname + url.search + url.hash === path, {
    timeout: 30000,
  })
  const url = page.url()
  async function check(target: string, saved: string | null) {
    await expect(button(page, target)).toBeVisible({ timeout: 25000 })
    await expect(page.getByText(account.name, { exact: true }).first()).toBeVisible({
      timeout: 25000,
    })
    await expect(login).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('BST_USER_ADDRESS'))).toBe(
      account.address
    )
    await expect(page).toHaveURL(url)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('html')).toHaveAttribute('data-page-width', 'limited')
    expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(saved)
    // Даем WebKit закончить запросы подменной ноды до следующей перезагрузки.
    await page.waitForLoadState('networkidle')
    await app.fits()
  }
  await check('Orbit', 'classic')
  if (process.env.E2E_DESIGN_PWA === '1') {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
    await page.context().setOffline(true)
  }
  for (const [target, next] of [
    ['Orbit', 'Classic'],
    ['Classic', 'Orbit'],
  ] as const) {
    await button(page, target).click()
    await confirm(page).click()
    await check(next, target.toLowerCase())
    await page.reload()
    await check(next, target.toLowerCase())
  }
})

for (const design of designs) {
  const target = design === 'Orbit' ? 'Classic' : 'Orbit'
  test(design + ' - несохраненная правка поста, удаление текста и репост', async ({ page }) => {
    test.setTimeout(60000)
    const app = await prepareDesign(page, design, { profiles: [], posts: [] }, 'ru', true)
    await app.visit('/top')
    const toggle = button(page, target)
    await expect(toggle).toBeVisible({ timeout: 25000 })
    await signInTestUser(page)
    await page.evaluate(async () => {
      const { useModalStore } = await import('/src/stores/modal-store.ts')
      useModalStore().openPostComposerModal({
        mode: 'edit',
        source: { txid: 'a'.repeat(64), message: 'Исходный текст', tags: ['test'] },
      })
    })
    const editor = page.locator('[data-draft-guard]')
    const text = editor.locator('textarea').first()
    await expect(text).toHaveValue('Исходный текст', { timeout: 20000 })
    // Нажатие через DOM проверяет защиту даже под маской окна редактора.
    await text.fill('')
    await toggle.evaluate((b) => (b as HTMLElement).click())
    await expect(changes(page)).toBeVisible()
    await expect(confirm(page)).toHaveCount(0)
    await expect(text).toBeVisible()
    await text.fill('Исходный текст')
    await page.evaluate(async () => {
      const { useModalStore } = await import('/src/stores/modal-store.ts')
      useModalStore().closePostComposerModal()
    })
    await expect(editor).toHaveCount(0)
    await page.evaluate(async () => {
      const { useModalStore } = await import('/src/stores/modal-store.ts')
      useModalStore().openPostComposerModal({
        mode: 'repost',
        source: { txid: 'b'.repeat(64), message: 'Пост' },
      })
    })
    await expect(text).toBeVisible()
    await text.fill('Черновик')

    await toggle.evaluate((b) => (b as HTMLElement).click())
    await expect(changes(page)).toBeVisible()
    await expect(confirm(page)).toHaveCount(0)
    await expect(text).toHaveValue('Черновик')
    await app.fits()
  })
  test(
    design + ' - звонок и загрузка во время подтверждения, черновик закрытого чата',
    async ({ page }) => {
      test.setTimeout(75000)
      const app = await prepareDesign(page, design, { profiles: [], posts: [] }, 'ru', true)
      await app.visit('/top')
      const toggle = button(page, target)
      await expect(toggle).toBeVisible({ timeout: 25000 })
      for (const [kind, reason] of [
        ['call', /Завершите звонок/],
        ['upload', /Проверьте незавершённые загрузки видео/],
        ['draft', /Отправьте или удалите черновики сообщений/],
      ] as const) {
        await toggle.click()
        await expect(confirm(page)).toBeVisible()
        await page.evaluate(async (kind) => {
          const { useAudioCallStore } =
            await import('/src/features/messenger/store/audio-call-store.ts')
          const { useVideoUploadsStore } = await import('/src/stores/video-uploads-store.ts')
          const { useMessengerChatStore } =
            await import('/src/features/messenger/store/messenger-chat-store.ts')
          if (kind === 'call') useAudioCallStore().pendingRoom = 'test'
          if (kind === 'upload')
            useVideoUploadsStore().$patch({
              jobs: [{ id: 'test', status: 'uploading', postStatus: 'none' }],
            })
          if (kind === 'draft') useMessengerChatStore().drafts.test = 'Черновик'
        }, kind)
        await confirm(page).click()
        await expect(confirm(page)).toBeHidden()
        await expect(page.getByText(reason).first()).toBeVisible()
        await expect(toggle).toBeVisible()
        await page.evaluate(async () => {
          const { useAudioCallStore } =
            await import('/src/features/messenger/store/audio-call-store.ts')
          const { useVideoUploadsStore } = await import('/src/stores/video-uploads-store.ts')
          const { useMessengerChatStore } =
            await import('/src/features/messenger/store/messenger-chat-store.ts')
          useAudioCallStore().pendingRoom = ''
          useVideoUploadsStore().$patch({ jobs: [] })
          delete useMessengerChatStore().drafts.test
        })
      }
      await toggle.click()
      await expect(confirm(page)).toBeVisible()
      await app.fits()
    }
  )
}

test('Вложение без текста защищено до записи и восстанавливается в обоих дизайнах', async ({
  page,
}) => {
  test.setTimeout(120000)
  const account = { address: 'PBXC5v3VYuYMCT5nQKNd1VJp2oMqccKtPy', name: 'test_reader' }
  const app = await prepareDesign(page, 'Classic', { profiles: [account], posts: [] })
  await app.visit('/limits')
  const login = page.getByRole('dialog', { name: 'Вход в аккаунт' })
  await login.locator('input[type=password]').fill('abandon '.repeat(11) + 'about')
  await login.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page).toHaveURL(/\/limits$/, { timeout: 20000 })
  await page.goto('/compose')
  const editor = page.locator('[data-draft-guard]')
  await expect(editor).toBeVisible({ timeout: 25000 })
  for (const [i, target] of ['Orbit', 'Classic'].entries()) {
    const base64 = await page.evaluate(async () => {
      const { settingsAPI } = await import('/src/db/apis/settings-api.ts')
      const set = settingsAPI.set
      settingsAPI.set = async (...args: Parameters<typeof set>) => {
        if (args[0].startsWith('bastyon_post_draft_images')) {
          await new Promise<void>((resolve) => {
            document.body.dataset.pending = 'yes'
            window.addEventListener('allow-save', () => resolve(), { once: true })
          })
        }
        return set(...args)
      }
      const canvas = document.createElement('canvas')
      canvas.getContext('2d')!.fillRect(0, 0, 50, 50)
      return canvas.toDataURL().split(',')[1]!
    })
    await editor
      .locator('input[type=file][accept="image/*"]')
      .first()
      .setInputFiles({
        name: 'attachment.png',
        mimeType: 'image/png',
        buffer: Buffer.from(base64, 'base64'),
      })
    await expect(page.locator('body')).toHaveAttribute('data-pending', 'yes', { timeout: 15000 })
    await button(page, target).click()
    await expect(page.getByText(/Дождитесь завершения текущей операции/).first()).toBeVisible()
    await expect(confirm(page)).toHaveCount(0)
    await page.evaluate(() => window.dispatchEvent(new Event('allow-save')))
    await expect
      .poll(() =>
        page.evaluate(
          async () => !(await import('/src/features/navigation/reload-guard.ts')).reloadBlocked()
        )
      )
      .toBe(true)
    await button(page, target).click()
    await confirm(page).click()
    await expect(button(page, i === 0 ? 'Classic' : 'Orbit')).toBeVisible({ timeout: 25000 })
    await expect(editor.locator('img[src^="data:image/"]')).toHaveCount(i + 1, { timeout: 15000 })
    await app.fits()
  }
})

import { test, expect, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { ALICE } from './support/mock-album'
import { patchStore } from './support/orbit-store'
import { installTauriMock } from './support/mock-ipfs'

const entry = '/src/designs/orbit/feed.html#'
const tab = (page: Page, id: string) => page.locator('[data-tab="' + id + '"]')
const panel = (page: Page) => page.locator('[data-panel]')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
test.beforeEach(async ({ page }) => {
  test.setTimeout(120000)
  await useMockNode(page, { profiles: [ALICE], posts: [], comments: [] })
  await page.route('**/_matrix/**', (r) => r.abort())
})
async function open(page: Page, id = 'general') {
  await page.goto(entry + '/settings?tab=' + id)
  await signIn(page)
  await expect(tab(page, id)).toHaveAttribute('aria-current', 'page', { timeout: 45000 })
}
async function signIn(page: Page) {
  await expect(page.getByTestId('settings-guest')).toBeVisible({ timeout: 45000 })
  await patchStore(page, 'auth', {
    address: ALICE.address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: ALICE,
  })
}
test('Гость не видит данные и не может очистить устройство', async ({ page }) => {
  await page.goto(entry + '/settings?tab=system')
  await expect(page.getByTestId('settings-guest')).toBeVisible({ timeout: 45000 })
  await expect(panel(page)).toHaveCount(0)
})
test('Общие настройки и уведомления применяются и переживают перезагрузку', async ({ page }) => {
  await open(page)
  const contrast = page.getByTestId('high-contrast-setting').getByRole('switch')
  await contrast.check()
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'more')
  const mobile = page.getByTestId('mobile-video-upload').getByRole('switch')
  const prev = await mobile.isChecked()
  await mobile.click()
  await tab(page, 'notifications').click()
  const sound = page.getByTestId('notify-sound').getByRole('switch')
  const start = await sound.isChecked()
  await sound.click()
  await expect(sound).toBeChecked({ checked: !start })
  await page.reload()
  await signIn(page)
  await expect(sound).toBeChecked({ checked: !start, timeout: 30000 })
  await tab(page, 'general').click()
  await expect(contrast).toBeChecked()
  await expect(mobile).toBeChecked({ checked: !prev })
  await page.goBack()
  await expect(tab(page, 'notifications')).toHaveAttribute('aria-current', 'page')
})
test('Раскладка, перемещение клавиатурой и сброс', async ({ page }) => {
  await open(page, 'layout')
  const header = page.getByTestId('layout-header')
  const first = header.getByRole('listitem').first()
  const id = await first.getAttribute('data-layout-id')
  await first.getByRole('button').press('ArrowDown')
  await expect(header.getByRole('listitem').nth(1)).toHaveAttribute('data-layout-id', id!)
  await expect(
    page.getByTestId('layout-menu').locator('[data-layout-id=settings]').getByRole('switch')
  ).toBeDisabled()
  await page.reload()
  await signIn(page)
  await expect(header.getByRole('listitem').nth(1)).toHaveAttribute('data-layout-id', id!, {
    timeout: 30000,
  })
  await header.getByRole('button').last().click()
  await expect(first).toHaveAttribute('data-layout-id', id!)
})
test('Узкое окно, разделы, история, отмена очистки и переход по прежней ссылке', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await open(page, 'whatsNew')
  await expect(panel(page).locator('article').first()).toBeVisible({ timeout: 20000 })
  for (const id of [
    'whatsNew',
    'blacklist',
    'appPermissions',
    'layout',
    'notifications',
    'general',
    'privateKey',
    'chats',
    'system',
  ]) {
    await tab(page, id).click()
    await expect(panel(page)).toHaveAttribute('data-panel', id)
    await expect(panel(page).locator('h2').first()).toBeVisible()
    await expect(tab(page, id)).toBeInViewport({ ratio: 0.9 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    ).toBeLessThanOrEqual(1)
  }
  await panel(page).getByRole('switch', { name: 'Анимации' }).uncheck()
  await expect(page.locator('html')).toHaveClass(/no-animations/)
  await panel(page).getByRole('button').last().click()
  await expect(page.getByRole('dialog')).toContainText('Очистить')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goto(entry + '/settings?tab=diagnostics')
  await expect(page).toHaveURL(/#\/explorer\/network/)
})
test('Переход к правилам чата по ссылке и архив', async ({ page }) => {
  await open(page)
  await page.goto(entry + '/settings?tab=chats&section=screen')
  await expect(page.getByTestId('settings-screen')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('settings-archive').click()
  await expect(page.getByTestId('archive-enabled')).toBeVisible()
  await page.getByTestId('settings-privacy').click()
  await expect(page.getByTestId('privacy-acceptInvites')).toBeVisible()
})
test('Компьютерные модули, отмена удаления IPFS и подключение', async ({ page }) => {
  await page.goto(entry + '/explorer')
  await expect(page.getByTestId('explorer')).toBeVisible({ timeout: 45000 })
  const calls: string[] = []
  await installTauriMock(page, [], (cmd) => {
    calls.push(cmd)
    return undefined
  })
  await open(page, 'modules')
  const card = page.getByTestId('ipfs-module')
  await expect(card).toContainText(/запущен/i, { timeout: 20000 })
  await card.getByRole('button').first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(calls).not.toContain('ipfs_uninstall')
  await tab(page, 'system').click()
  await expect(page.getByTestId('connection-mode').getByRole('radio')).toHaveCount(3)
  // Перестройка шапки после подключения подменного окружения.
  await patchStore(page, 'tor', { available: true })
  await tab(page, 'layout').click()
  const theme = page.getByTestId('layout-header').locator('[data-layout-id="theme"] label')
  await theme.click()
  await button(page, 'Tor').click()
  const toggle = page
    .getByRole('dialog', { name: 'Tor', exact: true })
    .getByRole('switch', { name: 'Tor', exact: true })
  await expect(toggle).not.toBeChecked()
  await toggle.locator('..').click()
  await expect(page.getByRole('dialog', { name: 'Включить Tor?' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Включить Tor?' })).toHaveCount(0)
  await expect(toggle).not.toBeChecked()
  expect(calls).not.toContain('tor_start')
  await page.keyboard.press('Escape')
  await button(page, 'IPFS').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Мои файлы' }).click()
  await expect(page).toHaveURL(/#\/my-files$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
// Только в тестовом браузере заранее создаем пустой сейф IndexedDB.
// Запуск витрины сам по себе не должен разблокировать хранилище.
async function security(page: Page) {
  await page.route('**/src/designs/orbit/feed.ts*', async (route) => {
    const response = await route.fetch()
    const body = await response.text()
    await route.fulfill({
      response,
      body: body.replace(
        /app\.mount\(/,
        `
    const vault=await import('/src/blockchain/storage/index.ts')
    const {ACCOUNT_STORAGE_PREFIX}=await import('/src/blockchain/constants/storage.ts')
    await vault.ensureInitialized()
    vault.saveEncryptedData('abandon '.repeat(11)+'about',{persistent:true,storageKey:ACCOUNT_STORAGE_PREFIX+${JSON.stringify(ALICE.address)}})
    app.mount(`
      ),
    })
  })
  await open(page)
  await tab(page, 'privateKey').click()
}
test('Резервная копия, пин-код, замок и повторное подтверждение перед показом', async ({
  page,
}) => {
  await security(page)
  await button(page, 'Проверить 12 слов').click()
  const dialog = page.getByRole('dialog')
  const fields = dialog.locator('input')
  await expect(fields).toHaveCount(3)
  for (const input of await fields.all())
    await input.fill((await input.locator('..').innerText()).includes('12') ? 'about' : 'abandon')
  await button(page, 'Проверить').click()
  await expect(dialog).toHaveCount(0)
  await button(page, 'Задать пин-код').click()
  await expect(dialog).toContainText('Придумайте пин-код')
  await page.keyboard.type('2580')
  await expect(dialog).toContainText('Повторите пин-код')
  await page.keyboard.type('2580')
  await expect(dialog).toHaveCount(0)
  await button(page, 'Показать приватный ключ').click()
  await button(page, 'Да, показать').click()
  await expect(dialog).toContainText('Подтвердите, что это вы')
  await page.keyboard.type('2580')
  await expect(panel(page).locator('code').first()).toBeVisible()
  await page.keyboard.press('Control+L')
  await expect(dialog).toHaveAccessibleName('Введите пин-код')
  await expect(page.locator('#app')).toHaveAttribute('inert', '')
  await page.keyboard.type('2580')
  await expect(dialog).toHaveCount(0)
  await expect(panel(page).locator('code')).toHaveCount(0)
})
test('Графический ключ проверяется после блокировки', async ({ page }) => {
  await security(page)
  await button(page, 'Задать графический ключ').click()
  const grid = page.getByRole('img', { name: /Поле графического ключа/ })
  const draw = async () => {
    await expect(grid).toBeVisible()
    const box = (await grid.boundingBox())!
    for (const i of [0, 1, 2, 5, 8]) {
      await page.mouse.move(
        box.x + (box.width * ((i % 3) + 0.5)) / 3,
        box.y + (box.height * (Math.floor(i / 3) + 0.5)) / 3,
        { steps: 5 }
      )
      if (!i) await page.mouse.down()
    }
    await page.mouse.up()
  }
  await draw()
  await expect(page.getByRole('dialog')).toContainText('Нарисуйте ключ ещё раз')
  await draw()
  await expect(panel(page)).toContainText('Вход по графическому ключу.')
  await page.keyboard.press('Control+L')
  await draw()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
test('Пароль-фраза требует верной резервной копии и повторного ввода', async ({ page }) => {
  await security(page)
  await button(page, 'Задать пароль-фразу').click()
  const dialog = page.getByRole('dialog')
  const fields = dialog.locator('input')
  await expect(fields).toHaveCount(3)
  for (const input of await fields.all()) await input.fill('wrong')
  await button(page, 'Проверить').click()
  await expect(dialog.getByRole('alert')).toContainText('Слова не совпадают')
  await expect(button(page, 'Проверить')).toBeInViewport({ ratio: 1 })
  for (const input of await fields.all())
    await input.fill((await input.locator('..').innerText()).includes('12') ? 'about' : 'abandon')
  await button(page, 'Проверить').click()
  await expect(fields).toHaveCount(2)
  const save = dialog.getByRole('button', { name: 'Сохранить' })
  await fields.first().fill('test-only')
  await expect(save).toBeDisabled()
  await fields.last().fill('test-only')
  await save.click()
  await expect(dialog).toHaveCount(0, { timeout: 20000 })
  await button(page, 'Убрать пароль-фразу').click()
  await fields.first().fill('test-only')
  await save.click()
  await expect(dialog).toHaveCount(0, { timeout: 20000 })
  await expect(button(page, 'Задать пароль-фразу')).toBeVisible()
})

test('Справка вкладки поверх настроек, возврат фокуса и F1', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await open(page, 'layout')
  const trigger = panel(page).locator('[data-help-link]').first()
  await trigger.click()
  const help = page.getByRole('dialog', { name: 'Справка', exact: true })
  await expect(help.locator('[data-help-key="layout"]')).toBeInViewport({ timeout: 20000 })
  await page.keyboard.press('Escape')
  await expect(help).toHaveCount(0)
  await expect(tab(page, 'layout')).toHaveAttribute('aria-current', 'page')
  await trigger.focus()
  await page.keyboard.press('F1')
  await expect(help.locator('[data-help-key="layout"]')).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(page).toHaveURL(/settings\?tab=layout$/)
})

import { test, expect, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { goTo } from './support/mock-mesh'
import { ME } from './support/mock-album'
import { patchStore } from './support/orbit-store'
const base = '/src/designs/orbit/feed.html#'
const apps = Array.from({ length: 65 }, (_, i) => ({
  id: 'demo' + i + '.app',
  name: 'Demo ' + i,
  scope: 'demo' + i + '.example',
  description: 'Service ' + i,
}))
test.beforeEach(async ({ page }) => {
  test.setTimeout(120000)
  await useMockNode(page, { profiles: [ME], posts: [], comments: [], apps })
  await page.route('https://*.example/**', (route) => {
    if (route.request().url().endsWith('b_manifest.json'))
      return route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: {
          id: 'local.app',
          name: 'Local Test',
          version: '1.0.0',
          description: 'Demo',
          author: ME.address,
          permissions: ['account', 'sign'],
        },
      })
    return route.fulfill({
      contentType: 'text/html',
      headers: { 'Cross-Origin-Embedder-Policy': 'credentialless' },
      body: '<main>Demo service</main><script>parent.postMessage({event:"loaded"},"*")</script>',
    })
  })
  await page.goto(base + '/miniapps')
  await expect(page.locator('main [data-app-name="Demo 0"]')).toBeVisible({ timeout: 45000 })
})
async function closeApp(page: Page) {
  await page.getByTestId('miniapp-close').click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Закрыть', exact: true })
    .last()
    .click()
  await expect(page).toHaveURL(/#\/miniapps$/)
}
test('Каталог, догрузка, избранное и запуск с боковой панели', async ({ page }) => {
  const cards = page.locator('main article')
  await expect(async () => {
    await cards.last().scrollIntoViewIfNeeded()
    await expect(cards).toHaveCount(apps.length + 1, { timeout: 1000 })
  }).toPass({ timeout: 30000 })
  await expect(cards.first()).toContainText('Barteron NextGen')
  await expect(cards.first().getByRole('button', { name: 'В избранное' })).toHaveCount(0)
  await cards
    .filter({ has: page.getByText('Demo 0', { exact: true }) })
    .getByRole('button', { name: 'В избранное' })
    .click()
  const pin = page.locator('aside').getByRole('button', { name: 'Demo 0', exact: true })
  await pin.click()
  await expect(page.locator('iframe')).toHaveAttribute(
    'sandbox',
    'allow-scripts allow-same-origin allow-forms allow-popups'
  )
  await expect(page.locator('iframe')).not.toHaveAttribute('inert', '')
  await closeApp(page)
  await page.getByRole('searchbox').fill('Demo 61')
  await expect(cards).toHaveCount(1)
  await expect(cards).toHaveText(/Demo 61/)
})
test('Установка из манифеста, подтверждение подписи и удаление', async ({ page }) => {
  await patchStore(page, 'auth', {
    address: ME.address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: ME,
  })
  await page.getByRole('button', { name: /Для разработчиков/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/Адрес приложения/).fill('local.example')
  await dialog.getByRole('button', { name: 'Загрузить', exact: true }).click()
  const frame = page.frameLocator('iframe').getByText('Demo service')
  await expect(frame).toBeVisible({ timeout: 15000 })
  await frame.evaluate(() =>
    parent.postMessage({ id: 'check', action: 'sign', data: { string: 'Demo invoice 123' } }, '*')
  )
  await expect(dialog).toContainText('Будет подписано: Demo invoice 123')
  await dialog.getByRole('button', { name: 'Отказать' }).click()
  await closeApp(page)
  const local = page.locator('article').filter({ hasText: 'Local Test' })
  await local.getByRole('button', { name: 'Удалить' }).click()
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(local).toHaveCount(0)
})
test('Узкое окно, платеж магазина без отправки и возврат из неизвестного сервиса', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  // WebKit delivers resize after setViewportSize resolves. Wait for the responsive layout.
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(360)
  await page
    .locator('main article')
    .getByRole('button', { name: /^Demo 0 / })
    .click()
  const frame = page.frameLocator('iframe').getByText('Demo service')
  const ext =
    '_' +
    Buffer.from(
      JSON.stringify({ a: 'p', ad: ME.address, v: 2, c: 'https://shop.example/paid', h: '42' })
    ).toString('hex')
  await frame.evaluate(
    (_, ext) => parent.postMessage({ id: 'invoice', action: 'ext', data: { ext } }, '*'),
    ext
  )
  const dialog = page.getByRole('dialog', { name: 'Подтверждение платежа' })
  await expect(dialog).toContainText(ME.address)
  await expect(dialog).toContainText('2 PKOIN')
  await expect(dialog).toContainText('shop.example')
  await dialog.getByRole('button', { name: 'Отмена' }).click()
  await closeApp(page)
  await goTo(page, '/app/unknown')
  await expect(page.getByText('Мини-приложение не найдено.')).toBeVisible()
  await page.getByTestId('miniapp-close').click()
  await expect(page.locator('article').first()).toBeVisible()
})

test('Окна видео и жалобы, отказ в доступе и отзыв разрешения', async ({ page }) => {
  await patchStore(page, 'auth', {
    address: ME.address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: ME,
  })
  await page
    .locator('main article')
    .getByRole('button', { name: /^Demo 0 / })
    .click()
  const frame = page.frameLocator('iframe').getByText('Demo service')
  await frame.evaluate(() =>
    parent.postMessage({ id: 'video', action: 'videos.opendialog', data: {} }, '*')
  )
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Видео для')
  await expect(dialog.locator('input[type=file]').first()).toHaveAttribute('accept', /video/)
  await page.keyboard.press('Escape')
  await frame.evaluate(() =>
    parent.postMessage(
      { id: 'report', action: 'complain', data: { entityTxid: '1'.repeat(64) } },
      '*'
    )
  )
  await expect(dialog.getByRole('radio')).toHaveCount(6)
  await page.keyboard.press('Escape')
  await frame.evaluate(() => parent.postMessage({ id: 'user', action: 'account' }, '*'))
  await expect(dialog).toContainText('Доступ к адресу')
  await dialog.getByRole('button', { name: 'Отказать' }).click()
  await closeApp(page)
  await page.getByRole('link', { name: 'Разрешения приложений' }).click()
  const entry = page.locator('[data-panel] section.card').filter({ hasText: 'demo0.app' })
  await expect(entry).toContainText('отказано')
  await entry.getByRole('button', { name: 'Отозвать', exact: true }).click()
  await expect(entry).toHaveCount(0)
})

test('Открытие поста по запросу сервиса и закрытие запроса при включении Tor', async ({ page }) => {
  await patchStore(page, 'auth', {
    address: ME.address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: ME,
  })
  await page
    .locator('main article')
    .getByRole('button', { name: /^Demo 0 / })
    .click()
  const frame = page.frameLocator('iframe').getByText('Demo service')
  await frame.evaluate(() =>
    parent.postMessage({ id: 'sign', action: 'sign', data: { string: 'Demo request' } }, '*')
  )
  await expect(page.getByRole('dialog')).toContainText('Demo request')
  await patchStore(page, 'tor', { enabled: true, available: true })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('iframe')).toHaveCount(0)
  await patchStore(page, 'tor', { enabled: false })
  const txid = '1'.repeat(64)
  await frame.evaluate(
    (_, txid) => parent.postMessage({ id: 'post', action: 'open.post', data: { txid } }, '*'),
    txid
  )
  await expect(page).toHaveURL(base + '/post/' + txid)
})

test('Подсказка выхода, таймаут SDK и повторный запуск сервиса', async ({ page }) => {
  let loads = 0
  await page.route('https://demo0.example/**', (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback()
    loads++
    return route.fulfill({
      contentType: 'text/html',
      headers: { 'Cross-Origin-Embedder-Policy': 'credentialless' },
      body: '<main>Waiting for SDK</main>',
    })
  })
  await page.clock.install()
  await page
    .locator('main article')
    .getByRole('button', { name: /^Demo 0 / })
    .click()
  const close = page.getByTestId('miniapp-close')
  const hint = close.getByText('Закрыть')
  await expect(hint).toBeVisible()
  await expect(page.getByText(/Demo 0.*инициализац/i)).toBeVisible()
  await page.clock.fastForward(5000)
  await expect(hint).toBeHidden()
  await expect(close).toHaveAccessibleName('Закрыть')
  await close.hover()
  await expect(hint).toBeVisible()
  await page.mouse.move(0, 0)
  await page.clock.fastForward(41000)
  const retry = page.getByRole('button', { name: 'Повторить', exact: true })
  await retry.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(close).toBeFocused()
  await expect(hint).toBeVisible()
  await retry.click()
  await expect.poll(() => loads).toBe(2)
  await page
    .frameLocator('iframe')
    .getByText('Waiting for SDK')
    .evaluate(() => {
      parent.postMessage({ event: 'loaded' }, '*')
    })
  await expect(page.locator('iframe')).not.toHaveAttribute('inert', '')
  await page.clock.fastForward(46000)
  await expect(retry).toBeHidden()
})

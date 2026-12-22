import { expect, test, type Page } from '@playwright/test'
import { designs, goTo, prepareDesign, signInTestUser, type Design } from './support/designs'
import { ME } from './support/mock-album'
import { installTauriMock, RadioBridge, meshcorePort } from './support/mock-mesh'
import { FakeAir, FakeCompanion } from '../src/mesh/meshcore/testing/fake-companion'

const apps = [
  { id: 'demo.app', name: 'Demo Lab', scope: 'demo.example' },
  { id: 'music.app', name: 'Audio Lab', scope: 'music.example' },
]
async function start(page: Page, design: Design) {
  const client = await prepareDesign(page, design, {
    profiles: [ME],
    posts: [],
    comments: [],
    apps,
  })
  await client.visit('/miniapps')
  await expect(page.getByRole('button', { name: /Demo Lab/ })).toBeVisible({ timeout: 30000 })
  await signInTestUser(page)
  return client
}

for (const design of designs) {
  test.describe(design + ' - настройки и сервисы', () => {
    test.setTimeout(120000)
    test('Контраст, мобильная раздача видео, вкладки и прежний адрес диагностики', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 790 })
      const { fits } = await start(page, design)
      await goTo(page, '/settings?tab=general')
      const tab = (id: string) => page.locator('[data-tab="' + id + '"]')
      const contrast = page.getByTestId('high-contrast-setting').getByRole('switch')
      await contrast.click()
      await expect(page.locator('html')).toHaveAttribute('data-contrast', 'more')
      const mobile = page.getByRole('switch', { name: /раздачу видео через мобильный интернет/i })
      const checked = await mobile.isChecked()
      await mobile.click()
      await tab('notifications').click()
      await expect(tab('notifications')).toHaveAttribute('aria-current', 'page')
      await page.goBack()
      await expect(tab('general')).toHaveAttribute('aria-current', 'page')
      await expect(contrast).toBeChecked()
      await expect(mobile).toBeChecked({ checked: !checked })
      await fits()
      await goTo(page, '/settings?tab=diagnostics')
      await expect(page).toHaveURL(/\/explorer\/network$/)
      await expect(page.getByText('Карта сети ещё не собрана')).toBeVisible()
    })
    test('MeshCore, выбор транспорта, подключение и отключение тестового радио', async ({
      page,
    }) => {
      const { fits } = await start(page, design)
      const radio = new FakeCompanion(new FakeAir(), { name: 'Radio Test', channels: [] })
      await installTauriMock(page, new RadioBridge(page, () => meshcorePort(radio)))
      await goTo(page, '/mesh?net=meshcore')
      await expect(page.getByRole('tab', { name: 'MeshCore' })).toHaveAttribute(
        'aria-selected',
        'true'
      )
      await page.getByRole('tab', { name: /Wi-Fi/ }).click()
      await expect(page.getByRole('button', { name: 'Подключить', exact: true })).toBeDisabled()
      await page.getByRole('tab', { name: /USB/ }).click()
      const device = page.getByRole('listitem').filter({ hasText: 'CP2102 USB to UART' })
      await device.getByRole('button', { name: 'Подключить' }).click()
      await expect(page.getByRole('heading', { name: 'Radio Test' })).toBeVisible({
        timeout: 20000,
      })
      await page.getByRole('button', { name: 'Отключить', exact: true }).click()
      await expect(device).toBeVisible()
      await fits()
    })
    test('Поиск сервиса, отказ в доступе, внешняя ссылка, выход и отзыв разрешений', async ({
      page,
    }) => {
      await page.addInitScript(() => {
        window.open = (url, target, features) => {
          sessionStorage.setItem('external', JSON.stringify([url, target, features]))
          return null
        }
      })
      await page.route('https://demo.example/**', (r) =>
        r.fulfill({
          contentType: 'text/html',
          headers: { 'Cross-Origin-Embedder-Policy': 'credentialless' },
          body: '<main>Demo Lab</main><script>parent.postMessage({event:"loaded"},"*")</script>',
        })
      )
      const { fits } = await start(page, design)
      const main = page.getByRole('main')
      await expect(main.getByRole('button', { name: /Audio Lab/ })).toBeVisible()
      await main.getByPlaceholder(/Поиск по приложениям/).fill('Demo')
      await expect(main.getByRole('button', { name: /Audio Lab/ })).toHaveCount(0)
      await main.getByRole('button', { name: /Demo Lab/ }).click()
      const frame = page.frameLocator('iframe').getByText('Demo Lab')
      await expect(frame).toBeVisible({ timeout: 15000 })
      await frame.evaluate(() => parent.postMessage({ id: 'user', action: 'account' }, '*'))
      const dialog = page.getByRole('dialog')
      await expect(dialog).toContainText('Доступ к адресу')
      await dialog.getByRole('button', { name: 'Отказать' }).click()
      await expect(dialog).toHaveCount(0)
      const url = 'https://docs.example/help?q=test'
      await frame.evaluate(
        (_, url) =>
          parent.postMessage({ id: 'link', action: 'openExternalLink', data: { url } }, '*'),
        url
      )
      await expect(dialog).toContainText('Внешние ссылки')
      await expect(dialog).toContainText('https://docs.example')
      await expect(dialog).not.toContainText('?q=test')
      const opened = () => page.evaluate(() => sessionStorage.getItem('external'))
      expect(await opened()).toBeNull()
      await dialog.getByRole('button', { name: 'Разрешить', exact: true }).click()
      await expect.poll(opened).toBe(JSON.stringify([url, '_blank', 'noopener,noreferrer']))
      await expect(dialog).toHaveCount(0)
      await page.getByTestId('miniapp-close').click()
      await dialog.getByRole('button', { name: 'Остаться' }).click()
      await expect(dialog).toHaveCount(0)
      await expect(frame).toBeVisible()
      await page.getByTestId('miniapp-close').click()
      await dialog.getByRole('button', { name: 'Закрыть', exact: true }).last().click()
      await expect(page).toHaveURL(/\/miniapps$/)
      await expect(dialog).toHaveCount(0)
      await goTo(page, '/settings?tab=appPermissions')
      const grants = main.getByRole('group', { name: 'demo.app' })
      await expect(grants).toContainText('отказано')
      await expect(grants).toContainText('Внешние ссылки')
      const revoke = grants.getByRole('button', { name: 'Отозвать', exact: true })
      await expect(revoke).toHaveCount(2)
      await revoke.first().click()
      await expect(revoke).toHaveCount(1)
      await revoke.click()
      await expect(grants).toHaveCount(0)
      await goTo(page, '/miniapps')
      await main.getByRole('button', { name: /Demo Lab/ }).click()
      await frame.evaluate(() => parent.postMessage({ id: 'new', action: 'account' }, '*'))
      await expect(dialog).toContainText('Доступ к адресу')
      await dialog.getByRole('button', { name: 'Отказать' }).click()
      await fits()
    })
  })
}

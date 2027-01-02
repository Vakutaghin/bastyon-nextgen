import { chooseOption } from './support/choose-option'
import { test, expect } from '@playwright/test'
import QRCode from 'qrcode'
import { useMockNode } from './support/mock-node'
import { signInTestUser } from './support/designs'
import { DATA, goTo, installTauriMock, RadioBridge, meshcorePort } from './support/mock-mesh'
import { FakeAir, FakeCompanion, FakeRepeater } from '../src/mesh/meshcore/testing/fake-companion'
import { contactLink } from '../src/mesh/meshcore/contacts'

test.use({ locale: 'ru-RU' })
for (const design of ['classic', 'orbit']) {
  test(design + ' MeshCore settings, QR, paths and role changes', async ({ page }) => {
    test.setTimeout(100000)
    const air = new FakeAir()
    const a = new FakeCompanion(air, { name: 'Field', model: 'T-Echo' })
    const b = new FakeRepeater(air, {
      name: 'Station',
      firmware: 'v1.16.0',
      publicKey: 'ab'.repeat(32),
    })
    b.meet(a)
    const c = new FakeCompanion(air, { name: 'Operator', publicKey: 'cd'.repeat(32) })
    FakeCompanion.introduce(a, c)
    a.contacts[1]!.path = 'ab'
    a.contacts[1]!.outPathLen = 1
    await useMockNode(page, DATA)
    await page.addInitScript((d) => localStorage.setItem('bastyon_design', d), design)
    await page.goto('/')
    await page.waitForSelector('#app > *', { timeout: 60000 })
    await page
      .getByRole('button', { name: 'Понятно' })
      .click({ timeout: 5000 })
      .catch(() => {})
    await signInTestUser(page)
    await installTauriMock(page, new RadioBridge(page, () => meshcorePort(a)))
    await goTo(page, '/mesh?net=meshcore')
    await page.getByText('CP2102 USB to UART', { exact: false }).first().waitFor()
    await page.getByRole('button', { name: 'Подключить', exact: true }).first().click()
    const prefs = page.getByTestId('mc-settings')
    await prefs.locator('summary').click()
    await prefs.getByLabel('TX (dBm)').fill('12')
    await prefs.getByText('Отмена').click()
    await expect(prefs.getByLabel('TX (dBm)')).toHaveValue('22')
    await prefs.getByLabel('TX (dBm)').fill('10')
    await prefs.getByText('Записать на радио').click()
    await expect(prefs.getByRole('status')).toHaveText('Радио подтвердило запись.')
    expect(a.power).toBe(10)
    const tools = page.getByTestId('mc-tools')
    const button = (name: string) => tools.getByRole('button', { name, exact: true })
    await tools.locator('summary').click()
    await button('QR').last().click()
    await expect(tools.getByAltText('MeshCore QR')).toBeVisible()
    await button('Скрыть').click()
    const url = contactLink({ name: 'River', type: 1, publicKey: '12'.repeat(32) })
    await button('QR').first().click()
    await page
      .locator('input[type=file][accept="image/*"]')
      .last()
      .setInputFiles({
        name: 'node.png',
        mimeType: 'image/png',
        buffer: await QRCode.toBuffer(url, { width: 640 }),
      })
    await expect(tools.locator('code')).toContainText('12121212 12121212')
    expect(a.contacts).toHaveLength(2)
    await button('Добавить').click()
    await expect.poll(() => a.contacts.length).toBe(3)
    await expect(tools.getByRole('combobox')).toHaveJSProperty('value', '12'.repeat(32))
    await chooseOption(tools.getByRole('combobox'), c.publicKey)
    await expect(tools.getByRole('img')).toBeVisible()
    await button('Station').click()
    await expect(tools.getByRole('combobox')).toHaveJSProperty('value', b.publicKey)
    await button('Войти').click()
    await expect(tools.getByText('Гость', { exact: true })).toBeVisible()
    await expect(button('Версия репитера')).toHaveCount(0)
    await button('Состояние').click()
    await expect(tools.getByText('Очередь передачи')).toBeVisible()
    await button('Закрыть доступ в приложении').click()
    await tools.getByLabel('Пароль').fill('admin')
    await button('Войти').click()
    await button('Версия репитера').click()
    await expect(tools.getByText('v1.16.0', { exact: true })).toBeVisible()
    await page.setViewportSize({ width: 360, height: 760 })
    await expect
      .poll(() => tools.evaluate((e) => e.scrollWidth - e.clientWidth))
      .toBeLessThanOrEqual(1)
  })
}

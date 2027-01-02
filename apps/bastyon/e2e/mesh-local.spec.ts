import { chooseOption } from './support/choose-option'
import { test, expect } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { signInTestUser } from './support/designs'
import { DATA, goTo, installTauriMock, RnsBridge } from './support/mock-mesh'

test.use({ locale: 'ru-RU' })
for (const design of ['classic', 'orbit']) {
  test(design + ' local TCP is opt-in and bound to one address', async ({ page }) => {
    test.setTimeout(90000)
    await useMockNode(page, DATA)
    await page.addInitScript((name) => localStorage.setItem('bastyon_design', name), design)
    await page.goto('/')
    await page.waitForSelector('#app > *', { timeout: 30000 })
    await page
      .getByRole('button', { name: 'Понятно' })
      .click({ timeout: 5000 })
      .catch(() => {})
    page.setDefaultTimeout(10000)
    await signInTestUser(page)
    await installTauriMock(page, new RnsBridge(page))
    await goTo(page, '/mesh?net=reticulum')
    const select = page.getByRole('combobox', { name: 'TCP', exact: true })
    await expect(select).toHaveJSProperty('value', 'tcp')
    await chooseOption(select, 'server')
    const enable = page.getByRole('button', { name: 'Включить сервер' })
    const ip = page.getByLabel('IPv4 этого устройства')
    await ip.fill('0.0.0.0')
    await expect(enable).toBeDisabled()
    await ip.fill('192.168.1.5')
    await enable.click()
    const address = page.getByText('192.168.1.5:4242', { exact: true })
    await expect(address).toBeVisible()
    await chooseOption(select, 'modem')
    const modem = page.getByLabel('Адрес радио')
    await expect(modem).toHaveValue('')
    await modem.fill('192.168.1.6')
    await modem.locator('xpath=ancestor::form').getByRole('button', { name: 'Добавить' }).click()
    await expect(page.getByText('192.168.1.6:4242', { exact: true })).toBeVisible()
    await address.locator('xpath=../..').getByRole('button', { name: 'Удалить' }).click()
    await expect(address).toHaveCount(0)
    await expect(page.getByText('192.168.1.6:4242', { exact: true })).toBeVisible()
  })
}

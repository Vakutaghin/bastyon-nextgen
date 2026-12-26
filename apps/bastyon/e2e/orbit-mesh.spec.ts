import { checkPaperQr } from './support/mesh-paper'
import { checkDeliverySchedule, checkRadioAutostart } from './support/mesh-resume'
import { checkUntrustedLxmf, checkRadioKeyChange } from './support/mesh-trust'
import { test, expect } from '@playwright/test'
import {
  DATA,
  goTo,
  installTauriMock,
  RnsBridge,
  MeshModule,
  RadioBridge,
  meshcorePort,
  meshtasticPort,
} from './support/mock-mesh'
import { useMockNode } from './support/mock-node'
import { FakeAir, FakeCompanion } from '../src/mesh/meshcore/testing/fake-companion'
import { FakeMeshAir, FakeMeshtasticDevice } from '../src/mesh/meshtastic/testing/fake-device'
import { patchStore } from './support/orbit-store'
import { ME } from './support/mock-album'

test.use({
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36',
})
test.beforeEach(async ({ page }) => {
  test.setTimeout(120000)
  await useMockNode(page, DATA)
  await page.goto('/src/designs/orbit/feed.html#/settings')
  await expect(page.getByTestId('settings-guest')).toBeVisible({ timeout: 45000 })
  await patchStore(page, 'auth', {
    address: ME.address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: ME,
  })
})
for (const net of ['meshcore', 'meshtastic']) {
  test('Установка модуля, выбор сети и подключение USB - ' + net, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 720 })
    const device =
      net === 'meshcore'
        ? new FakeCompanion(new FakeAir(), { name: 'Radio Test', channels: [] })
        : new FakeMeshtasticDevice(new FakeMeshAir(), { longName: 'Radio Test' })
    const module = new MeshModule(false)
    await installTauriMock(
      page,
      new RadioBridge(page, () =>
        device instanceof FakeCompanion ? meshcorePort(device) : meshtasticPort(device)
      ),
      module
    )
    await goTo(page, '/mesh?net=' + net)
    await page.getByRole('button', { name: /Скачать модуль/ }).click()
    await expect(page.getByRole('tab', { name: new RegExp(net, 'i') })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await page.getByRole('tab', { name: /Wi-Fi/ }).click()
    await expect(page.getByRole('button', { name: 'Подключить', exact: true })).toBeDisabled()
    await page.getByRole('tab', { name: /USB/ }).click()
    await page
      .getByRole('listitem')
      .filter({ hasText: 'CP2102 USB to UART' })
      .getByRole('button', { name: 'Подключить' })
      .click()
    await expect(page.getByRole('heading', { name: 'Radio Test' })).toBeVisible({ timeout: 20000 })
    if (net === 'meshcore') {
      await expect(
        page.locator('dd').filter({ hasText: /BW [\d.]+ kHz .*SF \d+ .*CR \d+/ })
      ).toBeVisible()
      await expect(page.getByText('0 / 8')).toBeVisible()
    }
    await checkRadioAutostart(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    await page.getByRole('button', { name: 'Отключить', exact: true }).click()
  })
}
test('Reticulum - запуск узла и смена вкладки', async ({ page }) => {
  const rns = new RnsBridge(page)
  await installTauriMock(page, rns)
  await goTo(page, '/mesh?net=reticulum')
  await page.getByRole('button', { name: 'Запустить' }).click()
  await expect(page.getByText(/Нет ключа аккаунта/)).toBeVisible()
  await patchStore(page, 'auth', { keyPair: { privateKey: '01'.repeat(32) } })
  await page.getByRole('button', { name: 'Запустить' }).click()
  await expect(page.getByText(RnsBridge.ADDRESS)).toBeVisible()
  await expect(page.getByText('на связи 1 из 1')).toBeVisible()
  await checkDeliverySchedule(page, rns)
  await checkPaperQr(page, rns)
  await checkUntrustedLxmf(page, rns, 'b1'.repeat(16))
  await page.getByRole('tab', { name: 'MeshCore' }).click()
  await expect(page).toHaveURL(/#\/mesh\?net=meshcore$/)
  await goTo(page, '/mesh')
  await expect(page.getByRole('tab', { name: 'MeshCore' })).toHaveAttribute('aria-selected', 'true')
})

test('Meshtastic - смена ключа сохраняет черновик', async ({ page }) => {
  const air = new FakeMeshAir()
  const radio = new FakeMeshtasticDevice(air, { longName: 'Radio Test' })
  radio.learn(new FakeMeshtasticDevice(air, { longName: 'Peer Test' }))
  await installTauriMock(page, new RadioBridge(page, () => meshtasticPort(radio)))
  await goTo(page, '/mesh?net=meshtastic')
  await page.getByRole('tab', { name: /USB/ }).click()
  await page
    .getByRole('listitem')
    .filter({ hasText: 'CP2102 USB to UART' })
    .getByRole('button', { name: 'Подключить' })
    .click()
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Peer Test' })
    .getByRole('button', { name: 'Написать' })
    .click()
  await checkRadioKeyChange(page, page.getByTestId('chat-input'))
})

import { chooseOption } from './support/choose-option'
import { test, expect } from '@playwright/test'
import QRCode from 'qrcode'
import { create, toBinary } from '@bufbuild/protobuf'
import { Telemetry, Portnums, Mesh } from '@meshtastic/protobufs'
import { useMockNode } from './support/mock-node'
import { signInTestUser } from './support/designs'
import { DATA, goTo, installTauriMock, RadioBridge, meshtasticPort } from './support/mock-mesh'
import { FakeMeshAir, FakeMeshtasticDevice } from '../src/mesh/meshtastic/testing/fake-device'
import { encodeChannelUrl } from '../src/mesh/meshtastic/codec'

test.use({ locale: 'ru-RU' })
for (const design of ['classic', 'orbit']) {
  test(design + ' Meshtastic settings, QR file and diagnostics', async ({ page }) => {
    test.setTimeout(90000)
    const air = new FakeMeshAir()
    const a = new FakeMeshtasticDevice(air, { longName: 'Alice' })
    const b = new FakeMeshtasticDevice(air, { longName: 'Bob' })
    a.learn(b)
    await useMockNode(page, DATA)
    await page.addInitScript((d) => localStorage.setItem('bastyon_design', d), design)
    await page.goto('/')
    await page.waitForSelector('#app > *', { timeout: 30000 })
    await page
      .getByRole('button', { name: 'Понятно' })
      .click({ timeout: 5000 })
      .catch(() => {})
    await signInTestUser(page)
    await installTauriMock(page, new RadioBridge(page, () => meshtasticPort(a)))
    await goTo(page, '/mesh?net=meshtastic')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await page.getByText('CP2102 USB to UART', { exact: false }).first().waitFor()
    await button('Подключить').first().click()
    await page.locator('summary').filter({ hasText: 'Настройки узла' }).click()
    await page.getByLabel('Лимит переходов (1-7)').fill('5')
    await button('Записать на радио').click()
    await expect.poll(() => a.lora.hopLimit).toBe(5)
    const url = encodeChannelUrl(
      ['Alfa', 'Bravo'].map((name) => ({ name, psk: crypto.getRandomValues(new Uint8Array(32)) })),
      null,
      true
    )
    const png = await QRCode.toBuffer(url, { width: 640 })
    const scan = async () => {
      await button('QR').click()
      await page
        .locator('input[type=file][accept="image/*"]')
        .last()
        .setInputFiles({ name: 'channels.png', mimeType: 'image/png', buffer: png })
      await expect(page.getByText(/#2 Bravo/)).toBeVisible()
    }
    await scan()
    await button('Отмена').click()
    expect(a.channels[1]?.role).toBe(0)
    await scan()
    await button('Подтвердить изменения').click()
    await expect.poll(() => a.channels[2]?.settings?.name).toBe('Bravo')
    await expect(button('Подтвердить изменения')).toHaveCount(0)
    await chooseOption(
      page.getByRole('combobox', { name: 'Набор каналов', exact: true }),
      'replace'
    )
    await page.getByPlaceholder('https://meshtastic.org/e/#...').fill(url)
    await button('Предпросмотр').click()
    await expect(page.getByText(/#0 Alfa/)).toBeVisible()
    await expect(page.getByText(/Удалить - LongFast/)).toBeVisible()
    await button('Отмена').click()
    expect(a.channels[0]?.settings?.name).toBe('')
    await button('Показать QR всех каналов').click()
    await expect(page.getByAltText('Meshtastic QR')).toBeVisible()
    await page.locator('summary').filter({ hasText: 'Сеть и измерения' }).click()
    a.inject({
      from: b.nodeNum,
      to: a.nodeNum,
      id: 41,
      payloadVariant: {
        case: 'decoded',
        value: {
          portnum: Portnums.PortNum.TELEMETRY_APP,
          payload: toBinary(
            Telemetry.TelemetrySchema,
            create(Telemetry.TelemetrySchema, {
              variant: { case: 'environmentMetrics', value: { temperature: 0 } },
            })
          ),
        },
      },
    })
    await expect(page.getByText('0 °C', { exact: true })).toBeVisible()
    await expect(page.getByRole('img', { name: 'Соседи и направление сигнала' })).toBeVisible()
    await button('Запросить маршрут').click()
    const request = () =>
      a.received
        .map((x) => x.payloadVariant)
        .find(
          (v) =>
            v.case === 'packet' &&
            v.value.payloadVariant.case === 'decoded' &&
            v.value.payloadVariant.value.portnum === Portnums.PortNum.TRACEROUTE_APP
        )
    await expect.poll(() => !!request()).toBe(true)
    const packet = request()
    if (packet?.case !== 'packet') throw Error('no trace request')
    a.inject({
      from: b.nodeNum,
      to: a.nodeNum,
      id: 42,
      payloadVariant: {
        case: 'decoded',
        value: {
          portnum: Portnums.PortNum.TRACEROUTE_APP,
          requestId: packet.value.id,
          payload: toBinary(
            Mesh.RouteDiscoverySchema,
            create(Mesh.RouteDiscoverySchema, { snrTowards: [13], snrBack: [-4] })
          ),
        },
      },
    })
    await expect(page.getByText(/3.25 dB/)).toBeVisible()
    await expect(page.getByText(/-1 dB/)).toBeVisible()
    await page.setViewportSize({ width: 380, height: 800 })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
      .toBeLessThanOrEqual(0)
  })
}

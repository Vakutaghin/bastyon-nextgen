import { chooseOption } from './support/choose-option'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { signInTestUser } from './support/designs'
import { DATA, goTo, installTauriMock, RadioBridge, meshcorePort } from './support/mock-mesh'
import { FakeAir, FakeCompanion } from '../src/mesh/meshcore/testing/fake-companion'
import { CMD } from '../src/mesh/meshcore/constants'

test.use({ locale: 'ru-RU' })
for (const design of ['classic', 'orbit']) {
  test(
    design + ' local mesh map, offline region and one private send',
    async ({ page, context, browserName }) => {
      test.setTimeout(110000)
      const air = new FakeAir()
      const radio = new FakeCompanion(air, { name: 'Base' })
      const other = new FakeCompanion(air, { name: 'Field' })
      FakeCompanion.introduce(radio, other)
      radio.contacts[0]!.lon = -1250000
      const tiles: string[] = []
      page.on('request', (req) => {
        const url = new URL(req.url())
        // Vite serves the reader itself as pmtiles.js during development.
        if (
          req.resourceType() === 'script' &&
          url.hostname === 'localhost' &&
          /pmtiles.*\.js$/.test(url.pathname)
        )
          return
        if (
          /tile[s]?\.|openstreetmap|openfreemap|\/\d+\/\d+\/\d+\b|\.pbf$/.test(
            url.hostname + url.pathname
          )
        )
          tiles.push(url.hostname + url.pathname)
      })
      await useMockNode(page, DATA)
      await page.addInitScript((d) => {
        localStorage.setItem('bastyon_design', d)
        localStorage.setItem('bastyon_locale', 'ru')
      }, design)
      await page.goto('/')
      await page.waitForSelector('#app > *', { timeout: 60000 })
      await page
        .getByRole('button', { name: 'Понятно' })
        .click({ timeout: 5000 })
        .catch(() => {})
      await signInTestUser(page)
      await installTauriMock(page, new RadioBridge(page, () => meshcorePort(radio)))
      await goTo(page, '/mesh?net=meshcore')
      await page.getByText('CP2102 USB to UART', { exact: false }).first().waitFor()
      await page.getByRole('button', { name: 'Подключить', exact: true }).first().click()
      await page.getByTestId('mc-settings').waitFor()
      const panel = page.getByTestId('mesh-map')
      const toggle = () => panel.locator(':scope > summary').click()
      const tx = () =>
        radio.received.filter((f) =>
          [CMD.SEND_TXT_MSG, CMD.SEND_SELF_ADVERT, CMD.SET_ADVERT_LATLON].some((v) => v === f[0])
        )
      await expect(panel.locator('canvas')).toHaveCount(0)
      expect(tiles).toEqual([])
      await toggle()
      const node = panel.getByRole('button', { name: /MeshCore \/ Field/ })
      await node.click()
      await expect(panel.getByText('0, -1.25', { exact: true })).toBeVisible()
      const filter = panel.getByRole('checkbox', { name: /MeshCore/ })
      await filter.uncheck()
      await expect(node).toHaveCount(0)
      await filter.check()
      const offline = page.getByTestId('map-offline')
      await offline.locator('summary').click()
      await context.setOffline(true)
      await offline.getByText('Установить обзор мира').click()
      await expect(offline.locator('code')).toHaveText(/^[0-9a-f]{64}$/)
      await toggle()
      await expect(panel.locator('canvas')).toHaveCount(0)
      await toggle()
      await offline.locator('summary').click()
      await expect(offline.locator('code')).toHaveText(/^[0-9a-f]{64}$/)
      await expect
        .poll(() =>
          panel.locator('canvas').evaluate((c) => {
            const p = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
            let count = 0
            for (let i = 0; i < p.length; i += 4)
              if (p[i] === 154 && p[i + 1] === 198 && p[i + 2] === 173) count++
            return count
          })
        )
        .toBeGreaterThan(100)
      // Playwright's WebKit offline switch also blocks FileReader and
      // File.arrayBuffer(). Keep HTTP(S) blocked during the local file import.
      const blockNetwork = (route: import('@playwright/test').Route) => route.abort()
      if (browserName === 'webkit') {
        await page.route(/^https?:/, blockNetwork)
        await context.setOffline(false)
      }
      const update = readFileSync('src/mesh/map/world.pmtiles')
      update[118] = 1
      const expected = createHash('sha256').update(update).digest('hex')
      await offline.locator('input[type=file]').setInputFiles({
        name: 'update.pmtiles',
        mimeType: 'application/vnd.pmtiles',
        buffer: update,
      })
      await offline.getByLabel('SHA-256').fill('0'.repeat(64))
      await offline.getByText('Проверить и установить').click()
      await expect(offline.getByRole('alert')).toBeVisible()
      await expect(offline.locator('code')).not.toHaveText(expected)
      await offline.getByLabel('SHA-256').fill(expected)
      await offline.getByText('Проверить и установить').click()
      await expect(offline.locator('code')).toHaveText(expected)
      await offline.getByRole('button', { name: 'Удалить' }).click()
      await expect(offline.locator('code')).toHaveCount(0)
      expect(tx()).toHaveLength(0)
      if (browserName === 'webkit') await page.unroute(/^https?:/, blockNetwork)
      else await context.setOffline(false)
      const share = page.getByTestId('map-share')
      await share.locator('summary').click()
      await share.getByLabel('Широта').fill('1.23456')
      await share.getByLabel('Долгота').fill('-2.34567')
      const send = share.getByRole('button', { name: 'Отправить один раз' })
      await expect(send).toBeDisabled()
      await chooseOption(share.getByRole('combobox', { name: 'Получатель' }), { index: 1 })
      await expect(send).toBeDisabled()
      await chooseOption(share.getByRole('combobox', { name: 'Точность' }), '2')
      await expect(share.getByText('geo:1.23,-2.35')).toBeVisible()
      await page.setViewportSize({ width: 360, height: 760 })
      await expect
        .poll(() => panel.evaluate((e) => e.scrollWidth - e.clientWidth))
        .toBeLessThanOrEqual(1)
      expect(tx()).toHaveLength(0)
      await send.click()
      await expect(panel.getByRole('status')).toContainText('в очереди')
      await expect.poll(() => other.offlineQueue.length).toBe(1)
      expect(new TextDecoder().decode(other.offlineQueue[0])).toContain('geo:1.23,-2.35')
      expect(tx()).toHaveLength(1)
      await page.setViewportSize({ width: 1280, height: 840 })
      await node.click()
      await panel.getByRole('button', { name: /Написать/ }).click()
      await expect(page.getByText('geo:1.23,-2.35', { exact: true }).last()).toBeVisible()
      await signInTestUser(page, {
        name: 'Second',
        address: 'PTestSecondProfileXXXXXXXXXXXXXXXX',
        reputation: 0,
      })
      await expect(panel.locator('canvas')).toHaveCount(0)
      await toggle()
      await expect(panel.getByText('Нет координат для выбранных сетей.')).toBeVisible()
      await expect(node).toHaveCount(0)
      expect(tiles).toEqual([])
    }
  )
}

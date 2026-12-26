import { expect, test } from '@playwright/test'
import pkg from '../package.json' with { type: 'json' }
import { prepareDesign } from './support/designs'

test('Orbit показывает версию, число скачиваний и результат проверки обновлений', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 850 })
  const client = await prepareDesign(page, 'Orbit', { profiles: [], posts: [] }, 'ru', true)
  let checks = 0
  await page.route('https://api.github.com/**/releases**', (route) => {
    if (route.request().url().endsWith('/latest')) {
      checks++
      return checks === 1
        ? route.fulfill({ json: { tag_name: 'v' + pkg.version } })
        : route.fulfill({ status: 503 })
    }
    return route.fulfill({
      json: [
        {
          assets: [
            { id: 1, download_count: 150 },
            { id: 2, download_count: 2 },
          ],
        },
      ],
    })
  })
  await client.visit('/')
  const footer = page.locator('nav footer:visible')
  await expect(footer).toContainText('v' + pkg.version, { timeout: 20000 })
  await expect(footer).toContainText('Скачали 152 раза')
  await footer.getByRole('button').click()
  await expect(footer).toContainText('Последняя версия')
  expect(checks).toBe(1)
  await page.getByRole('button', { name: 'Свернуть меню' }).click()
  await expect(footer.getByRole('button')).toHaveAttribute('title', /Скачали 152 раза/)
  await expect(footer.locator('small')).toHaveCount(0)
  await page.setViewportSize({ width: 360, height: 770 })
  await page.getByRole('button', { name: 'Меню', exact: true }).click()
  await expect(footer).toContainText('Скачали 152 раза')
  await footer.getByRole('button').click()
  await expect(footer).toContainText('Проверить не удалось')
  expect(checks).toBe(2)
  await client.fits()
})

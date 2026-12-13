import { expect, test } from '@playwright/test'
import { useMockNode } from './support/mock-node'

const author = { address: 'P' + '1'.repeat(33), name: 'demo_author' }
const posts = Array.from({ length: 12 }, (_, i) => ({
  txid: (i + 1).toString(16).repeat(64),
  address: author.address,
  message: `Публикация автора ${i + 1}`,
  ago: (i + 1) * 60,
}))

for (const [device, width, height, touch] of [
  ['Компьютер', 1366, 800, false],
  ['Планшет', 820, 1180, true],
  ['Телефон', 390, 844, true],
] as const) {
  test.describe(device, () => {
    test.use({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
      locale: 'ru-RU',
    })

    test('кнопка "Наверх" в ленте и после перехода в профиль', async ({ page }) => {
      await useMockNode(page, { profiles: [author], posts })
      await page.goto('/')
      await page.waitForSelector('#app > *', { timeout: 30_000 })
      await page
        .getByRole('button', { name: 'Понятно' })
        .click({ timeout: 5_000 })
        .catch(() => {})

      const button = page.getByRole('button', { name: 'Наверх', exact: true })
      const card = page.locator('.post-card').first()
      for (const profile of [false, true]) {
        if (profile) {
          await card.getByText(author.name, { exact: true }).first().click()
          await expect(page.getByTestId('profile-search-bar')).toBeVisible()
        }
        await expect(page.locator('.post-card').nth(6)).toBeAttached()
        await expect(button).toBeHidden()
        await page.evaluate(() => window.scrollTo({ top: innerHeight + 200, behavior: 'instant' }))
        await expect(button).toBeInViewport()
        const box = (await button.boundingBox())!
        const column = (await card.boundingBox())!
        expect(box.x + box.width / 2).toBeCloseTo(column.x + column.width / 2, 0)
        if (device === 'Телефон') {
          const nav = (await page.locator('nav[data-screen-edge="bottom"]').boundingBox())!
          expect(box.y + box.height).toBeLessThan(nav.y)
        }
        if (touch) await button.tap()
        else await button.click()
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
        await expect(button).toBeHidden()
      }
    })
  })
}

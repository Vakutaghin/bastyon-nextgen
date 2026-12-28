import { expect, test } from '@playwright/test'
import { useMockNode } from './support/mock-node'

test.use({ locale: 'ru-RU', viewport: { width: 1440, height: 800 } })
for (const design of ['Orbit', 'Classic']) {
  test(design + ' - прокрутка поста с клавиатуры сразу после открытия', async ({ page }) => {
    const address = 'P' + '1'.repeat(33)
    await useMockNode(page, {
      comments: [],
      profiles: [{ address, name: 'Автор' }],
      posts: Array.from({ length: 6 }, (_, index) => ({
        address,
        txid: (index + 1).toString().repeat(64),
        message: 'Длинная строка текста\n'.repeat(110),
      })),
    })
    const orbit = design === 'Orbit'
    await page.goto(orbit ? '/src/designs/orbit/feed.html#/' : '/')
    if (!orbit) {
      const welcome = page.getByRole('button', { name: 'Понятно' })
      await welcome.click({ timeout: 25000 })
      await expect(welcome).toBeHidden()
    }
    const card = page.locator('.post-card').first()
    await expect(card).toBeVisible({ timeout: 25000 })
    await page.keyboard.press('PageDown')
    // Дождаться конца плавной прокрутки ленты, прежде чем открыть окно поверх неё.
    let previous = 0
    await expect
      .poll(async () => {
        const current = await page.evaluate(() => scrollY)
        const settled = current > 100 && current === previous
        previous = current
        return settled
      })
      .toBe(true)
    if (orbit) await card.getByRole('link', { name: 'Открыть пост', exact: true }).click()
    else await card.getByTestId('post-time-link').click()
    const dialog = page.getByRole('dialog').filter({ has: page.locator('.post-card') })
    const body = dialog.locator(orbit ? ':scope > div' : '.ui-modal__body')
    await expect(body.locator('.post-card')).toBeVisible()
    await expect
      .poll(() => body.evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeGreaterThan(800)
    const top = () => body.evaluate((el) => el.scrollTop)
    await expect(body).toBeFocused()
    const background = await page.evaluate(() => scrollY)
    await page.keyboard.press('ArrowDown')
    await expect.poll(top).toBeGreaterThan(0)
    await page.keyboard.press('ArrowUp')
    await expect.poll(top).toBe(0)
    await page.keyboard.press('PageDown')
    await expect.poll(top).toBeGreaterThan(150)
    await page.keyboard.press('PageUp')
    await expect.poll(top).toBeLessThan(150)
    await page.keyboard.press('End')
    await expect.poll(top).toBeGreaterThan(800)
    await page.keyboard.press('Home')
    await expect.poll(top).toBe(0)
    await page.keyboard.press('Space')
    await expect.poll(top).toBeGreaterThan(150)
    await page.keyboard.press('Shift+Space')
    await expect.poll(top).toBe(0)
    expect(await page.evaluate(() => scrollY)).toBe(background)
  })
}

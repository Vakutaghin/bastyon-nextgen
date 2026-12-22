import { expect, test } from '@playwright/test'
import { designs, prepareDesign } from './support/designs'
import { ME } from './support/mock-album'

test.use({ serviceWorkers: 'block' })
const base = '/app/barteron.pocketnet.app'
const pagePath = '/category/search?search=demo&barteronMode=iframe#offers'
const embedded = process.env.VITE_BARTERON_MODE === 'embedded'

for (const design of designs) {
  test(design + ' - Barteron, резервный сайт и возврат к локальной версии', async ({ page }) => {
    test.setTimeout(120000)
    const { visit, fits } = await prepareDesign(page, design, {
      profiles: [ME],
      posts: [],
      comments: [],
    })
    const visits: string[] = []
    await page.route('https://barteron.club/**', (route) => {
      if (route.request().resourceType() !== 'document') return route.abort()
      visits.push(route.request().url())
      return route.fulfill({
        contentType: 'text/html',
        headers: { 'Cross-Origin-Embedder-Policy': 'credentialless' },
        body: '<main>Web market</main><script>parent.postMessage({event:"loaded"},"*")</script>',
      })
    })
    let block = true
    const modules: string[] = []
    await page.route(/\/(?:market\.vue|market-[\w-]+\.js)(?:\?|$)/, (route) => {
      modules.push(route.request().url())
      return block ? route.abort() : route.continue()
    })
    await visit('/miniapps')
    await expect(page.getByRole('main')).toBeVisible({ timeout: 30000 })
    expect(modules).toEqual([])
    await page.evaluate(() => {
      localStorage.setItem('barteronMode', 'iframe')
      localStorage.setItem('barteron:fixture:offer_draft', 'demo')
    })
    await visit(base + pagePath)
    if (embedded) {
      const status = page.locator('[data-barteron] [role="alert"]')
      await expect(status).toContainText('barteron.club', { timeout: 30000 })
      expect(modules.length).toBeGreaterThan(0)
      await expect(status.getByRole('button', { name: 'Повторить' })).toBeVisible()
      await expect(page.locator('iframe')).toHaveCount(0)
      expect(visits).toEqual([])
      await status.getByRole('button', { name: 'Открыть веб-версию один раз' }).click()
    }
    await expect(page.frameLocator('iframe').getByText('Web market')).toBeVisible({
      timeout: 30000,
    })
    await expect(page.locator('iframe')).toHaveAttribute('src', 'https://barteron.club' + pagePath)
    await expect(page.locator('[data-barteron]')).toHaveCount(0)
    expect(visits).toHaveLength(1)
    block = false
    await page.reload()
    if (embedded) {
      const shell = page.locator('[data-barteron] .shell')
      const retry = page
        .locator('[data-barteron] [role="alert"]')
        .getByRole('button', { name: 'Повторить' })
      await expect(shell.or(retry)).toBeVisible({ timeout: 30000 })
      if (await retry.isVisible()) await retry.click()
      await expect(shell).toBeVisible({ timeout: 30000 })
      await expect(page.locator('iframe')).toHaveCount(0)
      expect(visits).toHaveLength(1)
    } else {
      await expect(page.frameLocator('iframe').getByText('Web market')).toBeVisible({
        timeout: 30000,
      })
      expect(modules).toEqual([])
    }
    expect(await page.evaluate(() => localStorage.getItem('barteron:fixture:offer_draft'))).toBe(
      'demo'
    )
    await fits()
  })
}

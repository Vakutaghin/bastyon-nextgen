import { expect, test } from '@playwright/test'
import { prepareDesign } from './support/designs'

test('PWA загружает Barteron по запросу и сохраняет экран для повторного входа без сети', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium' ||
      process.env.E2E_DESIGN_PWA !== '1' ||
      process.env.VITE_BARTERON_MODE !== 'embedded'
  )
  test.setTimeout(120000)
  const { visit } = await prepareDesign(page, 'Classic', { profiles: [], posts: [] })
  await visit('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  const cached = () =>
    page.evaluate(async () => {
      const stores = await Promise.all((await caches.keys()).map((key) => caches.open(key)))
      const requests = (await Promise.all(stores.map((store) => store.keys()))).flat()
      return requests
        .map((req) => new URL(req.url).pathname)
        .filter((path) => /^\/assets\/(?:market[-.]|leaflet-|AutorenewPrompt-)/.test(path))
    })
  expect(await cached()).toEqual([])
  await visit('/app/barteron.pocketnet.app')
  const shell = page.locator('[data-barteron] .shell')
  await expect(shell).toBeVisible({ timeout: 30000 })
  await expect.poll(cached).toContainEqual(expect.stringMatching(/\/market-.*\.js$/))
  await page.waitForLoadState('networkidle')
  await page.context().setOffline(true)
  await page.reload()
  await expect(shell).toBeVisible({ timeout: 30000 })
  await expect(page.locator('iframe')).toHaveCount(0)
  await expect(page.getByTestId('miniapp-close')).toBeVisible()
})

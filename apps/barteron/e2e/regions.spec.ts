import { expect, test } from '@playwright/test'

test('select two regions, persist them, reset to all places', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('PMockUser1111111111111111111111111_autorenew_snooze', String(Date.now()))
  )
  await page.route('https://nominatim.openstreetmap.org/search?*', async (route) => {
    const params = new URL(route.request().url()).searchParams
    expect(params.get('polygon_geojson')).toBe('1')
    await route.fulfill({
      json: [35, 18].map((x, i) => ({
        category: 'boundary',
        osm_type: 'relation',
        osm_id: i + 1,
        display_name: i ? 'Южный край' : 'Северный край',
        geojson: {
          type: 'Polygon',
          coordinates: [
            [
              [x, 43],
              [x + 5, 43],
              [x + 5, 58],
              [x, 58],
              [x, 43],
            ],
          ],
        },
      })),
    })
  })
  await page.goto('/')
  const place =
    page.viewportSize()!.width < 768
      ? page.locator('.home-top__place')
      : page.getByTestId('header-location')
  const panel = page.getByTestId('location-panel')
  await place.click()
  await panel.getByRole('button', { name: 'По регионам' }).click()
  for (const label of ['Северный край', 'Южный край']) {
    const search = panel.getByRole('searchbox')
    await search.fill(label)
    await search.press('Enter')
    await panel.getByRole('button', { name: label, exact: true }).click()
  }
  await panel.getByTestId('location-save').click()
  await expect(place).toContainText('Северный край')
  await page.reload()
  await expect(page.getByTestId('new-offers')).toContainText('Северный край, Южный край')
  await expect(page.getByTestId('new-offers').locator('article').first()).toBeVisible()
  await page.goto('/category/1000/map')
  await expect(page.locator('.leaflet-overlay-pane path').first()).toBeAttached()
  await expect(page.locator('.omap-pin').first()).toBeVisible()
  await expect(page.locator('.mapview__warn')).toHaveCount(0)
  await page.goto('/')
  await place.click()
  await panel.getByRole('button', { name: 'Все регионы' }).click()
  await expect(place).not.toContainText('Северный край')
})

test('the full collecting category name fits', async ({ page }) => {
  await page.goto('/category/1')
  const heading = page.getByRole('heading', { name: /Коллекционирование/ }).first()
  await expect(heading).toBeVisible()
  for (const width of [1100, 768, 360, 320]) {
    await page.setViewportSize({ width, height: 820 })
    await expect
      .poll(() =>
        heading.evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            el.getBoundingClientRect().right <= innerWidth + 1
        )
      )
      .toBe(true)
  }
})

test('collecting stays inside its category row at the narrowest width', async ({ page }) => {
  const phone = page.viewportSize()!.width < 768
  await page.setViewportSize({ width: phone ? 320 : 768, height: 800 })
  await page.addInitScript(() =>
    localStorage.setItem('PMockUser1111111111111111111111111_autorenew_snooze', String(Date.now()))
  )
  await page.goto('/')
  await page.getByTestId('category-tiles').locator('button').click()
  const row = page
    .locator(phone ? '.cb__row' : '.mega__root')
    .filter({ hasText: 'Коллекционирование' })
    .first()
  await expect(row).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  expect(
    await row.evaluate((el) => {
      const text = el.querySelector('span')!
      const a = el.getBoundingClientRect()
      const b = text.getBoundingClientRect()
      return (
        el.scrollWidth <= el.clientWidth + 1 &&
        text.scrollWidth <= text.clientWidth + 1 &&
        b.bottom <= a.bottom + 1 &&
        b.right <= a.right + 1
      )
    })
  ).toBe(true)
})

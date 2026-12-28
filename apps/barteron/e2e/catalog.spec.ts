import { expect, test, type Page } from '@playwright/test'

/**
 * Stage 3 on the mock network: home, catalog with filters and search, the
 * place filter and the map. Desktop and phone; nothing leaves the machine.
 */
const ME = 'PMockUser1111111111111111111111111'
let outside: string[] = []

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1440) < 768
const list = (page: Page) => page.getByTestId('offer-list')

test.beforeEach(async ({ page }) => {
  // The renewal reminder (stage 4) would cover the page: e2e/item.spec.ts tests it.
  await page.addInitScript(
    (me) => localStorage.setItem(`${me}_autorenew_snooze`, String(Date.now())),
    ME
  )
  outside = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol.startsWith('http') && url.hostname !== 'localhost') outside.push(url.href)
  })
})

test.afterEach(() => {
  expect(outside).toEqual([])
})

test('home: tiles, hints, a match for my offer and new offers with «show more»', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByTestId('category-tiles')).toContainText('Велосипеды')
  // My laptop wants a mountain bike; Ilya's bike accepts laptops.
  await expect(page.getByTestId('may-match')).toContainText('Велосипед горный, рама M')
  await expect(page.getByTestId('may-match')).toContainText('Ноутбук')
  const feed = page.getByTestId('new-offers').locator('article')
  const first = await feed.count()
  expect(first).toBeGreaterThanOrEqual(12)
  await page.getByTestId('show-more').click()
  await expect.poll(() => feed.count()).toBeGreaterThan(first)
})

test('home: category names fit their tiles when the window shrinks', async ({ page }) => {
  const phone = isPhone(page)
  await page.goto('/')
  const tiles = page.getByTestId('category-tiles')
  await expect(tiles).toBeVisible()
  await page.evaluate(() => document.fonts.ready)

  if (!phone) {
    await expect(tiles.getByRole('link', { name: 'Коллекции' })).toBeVisible()
    await expect(page.getByTestId('footer')).toContainText(
      'Договорённости - ответственность пользователей.'
    )
  }

  for (const width of phone ? [390, 360, 320] : [1440, 1100, 1099, 768]) {
    await page.setViewportSize({ width, height: 800 })
    const overflow = await tiles.locator('.tiles__name:visible').evaluateAll(
      (labels, mobile) =>
        labels
          .filter((label) => {
            const lines = label.clientHeight / parseFloat(getComputedStyle(label).lineHeight)
            return label.scrollWidth > label.clientWidth || (mobile && lines > 1)
          })
          .map((label) => label.textContent),
      phone
    )
    expect(overflow, `category labels at ${width}px`).toEqual([])
    if (!phone) {
      const tops = await page
        .getByTestId('footer')
        .locator('nav')
        .evaluateAll((columns) => columns.map((col) => col.getBoundingClientRect().top))
      expect(new Set(tops).size, `footer columns at ${width}px`).toBe(1)
    }
  }
})

test('a category lists its subcategories and offers; a tile leads there', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('category-tiles').locator('a[href="/category/1000"]').click()
  await expect(page).toHaveURL(/\/category\/1000$/)
  await expect(page.getByTestId('catalog-title')).toHaveText('Велосипеды, самокаты, гироскутеры')
  await expect(list(page)).toContainText('Stels Navigator 300')
  await expect(list(page)).not.toContainText('Кофе в зёрнах')
})

test('Serbian «12.400» in the price filter is twelve thousand', async ({ page }) => {
  test.skip(isPhone(page), 'the phone sheet applies the same panel with «Prikaži»')
  await page.addInitScript((me) => localStorage.setItem(`${me}_locale`, '"sr-RS"'), ME)
  await page.goto('/category/1000')
  await page.locator('.fp__price-input').first().fill('12.400')
  await page.getByTestId('filters-apply').click()
  await expect(page).toHaveURL(/price=12400-/)
})

test('filters in the address: price from the node, condition here', async ({ page }) => {
  await page.goto('/category/1000?price=100-400')
  await expect(list(page)).toContainText('BMX Stark Madness')
  await expect(list(page)).not.toContainText('Горный Forward')
  if (!isPhone(page)) await expect(page.getByTestId('catalog')).toContainText('100–400 PKOIN')

  await page.goto('/category/1000?condition=new')
  await expect(list(page)).toContainText('Детский велосипед 16″')
  await expect(list(page)).not.toContainText('BMX Stark Madness')
})

test('back and forward between categories bring each one’s filters back', async ({ page }) => {
  await page.goto('/category/1000?condition=new')
  await expect(list(page)).toContainText('Детский велосипед 16″')
  await expect(list(page)).not.toContainText('BMX Stark Madness')
  // A subcategory starts without the filters.
  await page.locator('.catalog__sub').first().click()
  await expect(page).toHaveURL(/\/category\/\d+$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/category\/1000\?condition=new$/)
  await expect(list(page)).toContainText('Детский велосипед 16″')
  await expect(list(page)).not.toContainText('BMX Stark Madness')
  await page.goForward()
  await expect(page).toHaveURL(/\/category\/\d+$/)
})

test('filters panel: a price preset applies on «show»', async ({ page }) => {
  await page.goto('/category/1000')
  await expect(list(page)).toContainText('Велосипед горный, рама M')
  if (isPhone(page)) {
    await page.getByTestId('mobile-filters').click()
    await page.getByRole('dialog').getByRole('button', { name: '100–500' }).click()
    await page.getByTestId('filters-show').click()
  } else {
    await page.getByTestId('filters').getByRole('button', { name: '100–500' }).click()
    await page.getByTestId('filters-apply').click()
  }
  await expect(page).toHaveURL(/price=100-500/)
  // The filtered list is here (not an empty one still loading), without the dearer bike.
  await expect(list(page)).toContainText('BMX Stark Madness')
  await expect(list(page)).not.toContainText('Велосипед горный, рама M')
  await expect(list(page)).toContainText('Складной велосипед 20″')
})

test('search from the header finds offers in all categories', async ({ page }) => {
  await page.goto('/')
  if (isPhone(page)) {
    await page.getByTestId('mobile-search').click()
    await page.getByRole('dialog').getByRole('searchbox').fill('велосипед')
    await page.getByRole('dialog').getByRole('searchbox').press('Enter')
  } else {
    await page.getByRole('searchbox').first().fill('велосипед')
    await page.getByRole('searchbox').first().press('Enter')
  }
  await expect(page).toHaveURL(/\/category\/search\?search=/)
  await expect(page.getByTestId('catalog-title')).toHaveText('«велосипед»')
  await expect(list(page)).toContainText('Детский велосипед 16″')
  // The search goes to the history on this device.
  const history = await page.evaluate(
    (me) => localStorage.getItem(`barteron:v1:mainnet:${me}:search_history`),
    ME
  )
  expect(JSON.parse(history ?? '[]')).toContain('велосипед')
})

test('browse filtered search results and return in one step', async ({ page }) => {
  await page.goto('/category/search?search=велосипед&condition=new&price=100-500')
  const links = list(page).locator('a[href*="/barter/"]')
  await expect(links).toHaveCount(2)
  const results = page.url()
  const titles = await links.allTextContents()
  await links.first().click()
  const nav = page.getByTestId('catalog-navigation')
  const previous = nav.getByRole('button', { name: 'Предыдущее объявление' })
  const next = nav.getByRole('button', { name: 'Следующее объявление' })
  await expect(nav).toContainText('1 из 2')
  await expect(previous).toBeDisabled()
  await next.click()
  await expect(page.getByTestId('item-page')).toContainText(titles[1]!)
  await expect(next).toBeDisabled()
  await previous.click()
  await expect(page.getByTestId('item-page')).toContainText(titles[0]!)
  await next.click()
  await expect(nav).toContainText('2 из 2')
  await nav.getByRole('button', { name: 'К результатам поиска' }).click()
  await expect(page).toHaveURL(results)
  await expect(links).toHaveText(titles)
})

test('single result has a way back, direct links have no unrelated search', async ({ page }) => {
  await page.goto('/category/search?search=BMX')
  const link = list(page).locator('a[href*="/barter/"]')
  await expect(link).toHaveCount(1)
  await link.click()
  const nav = page.getByTestId('catalog-navigation')
  await expect(nav.getByRole('button', { name: 'К результатам поиска' })).toBeVisible()
  await expect(nav.getByRole('button')).toHaveCount(1)
  const direct = await page.context().newPage()
  await direct.goto(page.url())
  await expect(direct.getByTestId('item-page')).toContainText('BMX')
  await expect(direct.getByTestId('catalog-navigation')).toHaveCount(0)
  await direct.close()
})

test('browse beyond the loaded page and restore the catalog scroll', async ({ page }) => {
  await page.goto('/category/search')
  const links = list(page).locator('a[href*="/barter/"]')
  await expect(page.getByTestId('show-more')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const count = await links.count()
  const last = links.last()
  await last.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const top = await page.evaluate(() => window.scrollY)
  expect(top).toBeGreaterThan(0)
  await last.click()
  const nav = page.getByTestId('catalog-navigation')
  await expect(nav).toContainText(`${count} из ${count}+`)
  await nav.getByRole('button', { name: 'Следующее объявление' }).click()
  await expect(nav).toContainText(`${count + 1} из`)
  await expect(nav.getByRole('button', { name: 'К списку объявлений' })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/category\/search$/)
  await expect(links.nth(count)).toBeAttached()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(top, 0)
})

test('nothing found says why and offers the next step', async ({ page }) => {
  await page.goto('/category/1000?search=тандем')
  await expect(page.getByTestId('catalog-empty')).toContainText('По запросу «тандем» ничего нет')
  await page.getByRole('link', { name: 'Искать во всех категориях' }).click()
  await expect(page).toHaveURL(/\/category\/search\?search=/)
})

test('place filter: saved under the old key and shown in the lists', async ({ page }) => {
  await page.goto('/')
  if (isPhone(page)) {
    await page.locator('.home-top__place').click()
  } else {
    await page.getByTestId('header-location').click()
  }
  await page.getByTestId('location-panel').getByRole('radio', { name: '25 км' }).click()
  await page.getByTestId('location-save').click()
  const stored = await page.evaluate(
    (me) => localStorage.getItem(`barteron:v1:mainnet:${me}:location`),
    ME
  )
  const location = JSON.parse(stored ?? '{}')
  expect(typeof location.bounds?._southWest?.lat).toBe('number')
  // 25 km around: a square 50 km across, about 0.45° from south to north.
  const span = location.bounds._northEast.lat - location.bounds._southWest.lat
  expect(span).toBeGreaterThan(0.42)
  expect(span).toBeLessThan(0.48)
  expect(location.zoom).toBe(10)
  await expect(page.getByTestId('new-offers')).toContainText('25 км вокруг')
})

test('favourites: the heart keeps the id under the old key', async ({ page }) => {
  await page.goto('/category/1000')
  await list(page)
    .locator('article')
    .first()
    .getByRole('button', { name: /избранное/i })
    .click()
  const liked = await page.evaluate(
    (me) => localStorage.getItem(`barteron:v1:mainnet:${me}:like`),
    ME
  )
  expect(JSON.parse(liked ?? '[]')).toHaveLength(1)
})

test('map: offers of the area; «search this area» saves it as the filter', async ({ page }) => {
  await page.goto('/category/1000/map')
  await expect(page.getByTestId('map-page')).toBeVisible()
  await expect(page.locator('.omap-pin').first()).toBeVisible()
  await page.getByTestId('search-here').click()
  await expect(page.getByTestId('search-here')).toBeHidden()
  const stored = await page.evaluate(
    (me) => localStorage.getItem(`barteron:v1:mainnet:${me}:location`),
    ME
  )
  expect(JSON.parse(stored ?? '{}').bounds).toBeTruthy()
})

test('map: the node not answering is an error with «Повторить», not an empty area', async ({
  page,
}) => {
  // Each read is tried twice (one retry).
  await page.addInitScript(() => {
    ;(window as { __barteronMockSetup?: unknown }).__barteronMockSetup = {
      failRpc: [{ method: 'getbarteronfeed', times: 2 }],
    }
  })
  await page.goto('/category/1000/map')
  // The phone shows the strip under the map, the desktop the list beside it.
  const where = page.getByTestId(isPhone(page) ? 'map-strip' : 'map-list')
  await expect(where).toContainText('Не удалось загрузить объявления', { timeout: 10_000 })
  await expect(where).not.toContainText('В этой области объявлений нет')
  await where.getByRole('button', { name: 'Повторить' }).click()
  await expect(page.locator('.omap-pin').first()).toBeVisible()
  await expect(where).not.toContainText('Не удалось загрузить объявления')
})

import { patchStore } from './support/orbit-store'
import { expect, test, type Page } from '@playwright/test'
import { createMockNetwork, demoNetworkData, demoTxid, SELLERS } from '@nextgen/barteron/fixtures'
import { designs, goTo, prepareDesign, signInTestUser, type Design } from './support/designs'
import { useMockNode } from './support/mock-node'
import { ME } from './support/mock-album'

const base = '/app/barteron.pocketnet.app'
const bike = 'Велосипед горный, рама M'
// The shell can mount before the initial route and mini app registry are ready.
async function signInFromCatalog(page: Page) {
  await expect(
    page.getByRole('button', { name: /Barteron NextGen.*Встроено.*Открыть/ })
  ).toBeVisible({ timeout: 30000 })
  await signInTestUser(page)
}
const offer = base + '/barter/' + demoTxid('bike')
async function setup(page: Page, design: Design, withMedia = false) {
  const { visit, fits } = await prepareDesign(page, design, {
    profiles: [ME],
    posts: [],
    comments: [],
  })
  const data = demoNetworkData('PMockUser1111111111111111111111111')
  if (withMedia) {
    data.offers!.find((o) => o.hash === demoTxid('bike'))!.p!.s5 = JSON.stringify([
      'https://bastyon.com:8092/i/bike.png',
      'https://other.invalid/ignored.png',
    ])
    data.profiles!.find((u) => u.address === SELLERS.ilya)!.i =
      'https://peertube9999.pocketnet.app/images/' + 'a'.repeat(32) + '/seller.png'
  }
  const network = createMockNetwork({ ...data, blockMs: 0 })
  await page.route('https://docs.pocketnet.app/**', (route) =>
    route.fulfill({
      headers: { 'Cross-Origin-Embedder-Policy': 'credentialless' },
      contentType: 'text/html',
      body: '<main>Demo docs</main><script>parent.postMessage({event:"loaded"},"*")</script>',
    })
  )
  const blocked: string[] = []
  await page.route('https://barteron.club/**', (route) => {
    blocked.push(route.request().url())
    return route.abort()
  })
  await page.route(/\/rpc(?:-ex)?\/get(?:barteron\w+|userprofile)(?:\?|$)/, async (route) => {
    const req = route.request()
    if (req.method() !== 'POST') return route.fallback()
    const { method, parameters } = req.postDataJSON()
    if (
      !network.rpc[method] ||
      (method === 'getuserprofile' && !JSON.stringify(parameters).includes('PDemo'))
    )
      return route.fallback()
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { result: 'success', data: network.rpc[method]!(parameters) },
    })
  })
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (name, version) {
      if (name === 'barteron-auth') sessionStorage.setItem('test:market-vault-open', '1')
      return open.call(this, name, version)
    }
  })
  const root = page.locator('[data-barteron]')
  const check = async () => {
    await fits()
    expect(blocked).toEqual([])
    await expect(page.getByTestId('desktop-auth')).toHaveCount(0)
    await expect(page.getByTestId('auth-key')).toHaveCount(0)
    expect(await page.evaluate(() => sessionStorage.getItem('test:market-vault-open'))).toBeNull()
    await expect(page.locator('iframe')).toHaveCount(0)
    expect(await root.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    expect(
      await root.evaluate((el) => getComputedStyle(el).getPropertyValue('--page').trim())
    ).toMatch(/^#/)
    expect(
      await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--page')
      )
    ).toBe('')
  }
  return { visit, check, root }
}
for (const design of designs) {
  test.describe(design + ' - встроенный Barteron', () => {
    test.setTimeout(120000)
    test('кнопка выезжает без сдвига шапки, виджет только над встроенным рынком', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1200, height: 820 })
      const { visit, root, check } = await setup(page, design)
      await page.route('**/_matrix/**', (route) => route.abort())
      await visit('/miniapps')
      await signInFromCatalog(page)
      const launcher = page.getByTestId('chat-launcher')
      await expect(launcher).toBeVisible()
      await goTo(page, base)
      const create = root.locator('.header__create')
      await expect(create).toBeVisible({ timeout: 30000 })
      const petal = page.getByTestId('miniapp-close')
      const left = () => petal.evaluate((el) => Math.round(el.getBoundingClientRect().left))
      await expect.poll(left, { timeout: 10000 }).toBe(1200 - 34)
      const header = await create.boundingBox()
      const width = (await petal.boundingBox())!.width
      expect(width).toBeGreaterThan(34)
      await expect(petal).toHaveCSS('transition-property', /transform/)
      await page.mouse.move(1182, 30)
      await expect.poll(left).toBe(Math.round(1200 - width))
      expect(await create.boundingBox()).toEqual(header)
      await page.mouse.move(500, 500)
      await expect.poll(left).toBe(1200 - 34)
      expect(await create.boundingBox()).toEqual(header)
      await check()

      await expect(launcher).toBeVisible()
      const box = (await launcher.boundingBox())!
      expect(box.x).toBeGreaterThan(1100)
      expect(box.y).toBeGreaterThan(720)
      await patchStore(page, 'appPreferences', { chatButton: false })
      await expect(launcher).toHaveCount(0)
      await patchStore(page, 'appPreferences', { chatButton: true })
      await launcher.click()
      const widget =
        design === 'Classic'
          ? page.locator('[data-testid="chat-launcher"][aria-expanded="true"]')
          : page.getByTestId('orbit-messenger')
      await expect(widget).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(widget).toHaveCount(0)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(create).toBeVisible()
      await launcher.click()
      await expect(widget).toBeVisible()
      await goTo(page, '/app/app.pocketnet.docs')
      await expect(page.locator('iframe')).toBeVisible({ timeout: 30000 })
      await expect(launcher).toHaveCount(0)
      await expect(widget).toHaveCount(0)
      await goTo(page, '/miniapps')
      await expect(launcher).toBeVisible()
    })
    test('подпись по запросу, опрос, модерация и кошелек', async ({ page }) => {
      const { visit, root, check } = await setup(page, design)
      const calls: string[] = []
      const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Allow-Methods': 'POST,OPTIONS',
      }
      await page.route('https://p2p.back.pocketnet.app/**', (route) => {
        const req = route.request()
        if (req.method() !== 'POST') return route.fulfill({ headers })
        const path = new URL(req.url()).pathname
        calls.push(path)
        expect(req.postDataJSON().address).toBe(ME.address)
        if (path.endsWith('/get')) {
          expect(JSON.parse(req.headers().signature!).address).toBe(ME.address)
          return route.fulfill({ headers, json: { subscription: null } })
        }
        expect(req.headers().signature).toBeUndefined()
        return route.fulfill({ headers, json: { result: 'success', status: 'new' } })
      })
      await visit('/miniapps')
      await signInFromCatalog(page)
      await goTo(page, base + '/transfer')
      await root
        .getByRole('button', { name: 'Разрешить доступ к аккаунту' })
        .click({ timeout: 30000 })
      const allow = page.getByRole('button', { name: 'Разрешить', exact: true }).last()
      await allow.click()
      await expect(root.getByTestId('transfer-prepare')).toBeVisible()
      const cabinet = base + '/profile/' + ME.address
      await goTo(page, cabinet + '#notifications')
      const telegram = root.getByTestId('bot-telegram')
      await expect(telegram).toHaveAttribute('data-state', 'manual')
      await telegram.getByTestId('bot-check').click()
      await expect(allow).toBeVisible({ timeout: 15000 })
      expect(calls).toHaveLength(0)
      await allow.click()
      await expect(telegram).toHaveAttribute('data-state', 'disconnected')
      expect(calls).toEqual(['/barteron/telegram-notifications/subscriptions/get'])
      await goTo(page, cabinet + '#settings')
      await root.getByTestId('settings-survey').click()
      await root.getByTestId('survey-answer1').fill('Пример')
      await root.getByTestId('survey-send').click()
      await root.getByTestId('survey-done').click()
      expect(calls).toContain('/barteron/survey/form')
      await goTo(page, base + '/barter/moderation')
      await expect(root.getByTestId('moderation-page')).toBeVisible()
      await goTo(page, cabinet + '#wallet')
      await expect(root.getByTestId('cabinet-wallet')).toBeVisible()
      await check()
      await root.getByRole('button', { name: 'История операций' }).click()
      await expect(page).toHaveURL(/\/wallets\?tab=history/)
    })

    test('карта, фото, курсы и переключение Tor при открытом объявлении', async ({ page }) => {
      const { visit, root, check } = await setup(page, design, true)
      const seen: string[] = []
      const direct: string[] = []
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        'base64'
      )
      await page.route(
        /^https:\/\/(?:pocketnet\.app:8092|bastyon\.com:8092|peertube9999\.pocketnet\.app|other\.invalid|api\.coingecko\.com|api\.nbrb\.by|(?:nominatim|tile)\.openstreetmap\.org)\//,
        (route) => {
          const req = route.request()
          const url = new URL(req.url())
          const headers = { 'Access-Control-Allow-Origin': '*' }
          if (
            req.resourceType() !== 'fetch' ||
            url.host === 'other.invalid' ||
            url.host === 'bastyon.com:8092'
          )
            direct.push(url.href)
          seen.push(url.host + url.pathname)
          if (url.host === 'api.coingecko.com')
            return route.fulfill({
              headers,
              json: { pocketcoin: { usd: 0.1, rub: 10, eur: 0.09, kzt: 50, uah: 4 } },
            })
          if (url.host === 'api.nbrb.by')
            return route.fulfill({
              headers,
              json: { Cur_Abbreviation: 'USD', Cur_OfficialRate: 3, Cur_Scale: 1 },
            })
          if (url.host === 'nominatim.openstreetmap.org')
            return route.fulfill({
              headers,
              json: { lat: '44', lon: '20', address: { city: 'Тестоград' } },
            })
          return route.fulfill({
            headers,
            contentType: url.port === '8092' ? 'application/octet-stream' : 'image/png',
            body: png,
          })
        }
      )
      await visit(offer)
      await expect(root.getByRole('heading', { name: bike })).toBeVisible({ timeout: 30000 })
      await expect(root.locator('.gal__stage img').first()).toHaveAttribute('src', /^blob:/)
      await expect(root.locator('.iloc__place').first()).toContainText('Тестоград', {
        timeout: 10000,
      })
      await expect(root.locator('.leaflet-tile-loaded').first()).toHaveAttribute('src', /^blob:/)
      // Аватар продавца загружается только вблизи видимой области.
      const avatar = root
        .getByRole('region', { name: 'Продавец', exact: true })
        .locator('.ui-avatar__img')
        .first()
      await avatar.scrollIntoViewIfNeeded({ timeout: 10000 })
      await expect(avatar).toHaveAttribute('src', /^blob:/)
      await expect
        .poll(() => seen)
        .toEqual(
          expect.arrayContaining([
            'pocketnet.app:8092/i/bike.png',
            'peertube9999.pocketnet.app/images/' + 'a'.repeat(32) + '/seller.png',
            'api.nbrb.by/exrates/rates/USD',
          ])
        )
      await check()
      await patchStore(page, 'tor', { available: true, enabled: true })
      await expect(page.getByText('Мини-приложения недоступны', { exact: false })).toBeVisible()
      await expect(root).toHaveCount(0)
      const count = seen.length
      await goTo(page, base + '/nearby')
      await expect(page.locator('iframe')).toHaveCount(0)
      expect(seen).toHaveLength(count)
      await patchStore(page, 'tor', { enabled: false })
      await goTo(page, offer)
      await expect(root.locator('.gal__stage img').first()).toHaveAttribute('src', /^blob:/)
      expect(direct).toEqual([])
      await check()
    })
    test('при отказе в геолокации можно выбрать место вручную', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 850 })
      const { visit, root, check } = await setup(page, design)
      await page.addInitScript(() =>
        Object.defineProperty(navigator, 'geolocation', {
          value: {
            getCurrentPosition() {
              sessionStorage.setItem('geo-called', '1')
            },
          },
        })
      )
      await page.route('https://nominatim.openstreetmap.org/search?*', (route) =>
        route.fulfill({
          headers: { 'Access-Control-Allow-Origin': '*' },
          json: [{ lat: '42', lon: '23', display_name: 'Тестоград' }],
        })
      )
      await visit(base)
      await root.getByTestId('header-location').click({ timeout: 30000 })
      const panel = root.getByTestId('location-panel')
      await panel.getByRole('button', { name: 'Моё местоположение' }).click()
      await page.getByRole('button', { name: 'Отказать', exact: true }).last().click()
      await expect(panel.getByTestId('location-denied')).toBeVisible()
      expect(await page.evaluate(() => sessionStorage.getItem('geo-called'))).toBeNull()
      await panel.getByRole('searchbox').fill('Тестоград')
      await panel.getByRole('button', { name: 'Тестоград' }).click()
      await panel.getByTestId('location-save').click()
      await expect(panel).toHaveCount(0)
      await check()
    })
    test('регион по границам в каталоге', async ({ page }) => {
      const { visit, root, check } = await setup(page, design)
      await page.route('https://nominatim.openstreetmap.org/search?*', (route) =>
        route.fulfill({
          headers: { 'Access-Control-Allow-Origin': '*' },
          json: [
            {
              category: 'boundary',
              osm_type: 'relation',
              osm_id: 55,
              display_name: 'Тестовый край',
              geojson: {
                type: 'Polygon',
                coordinates: [
                  [
                    [35, 54],
                    [39, 54],
                    [39, 58],
                    [35, 58],
                    [35, 54],
                  ],
                ],
              },
            },
          ],
        })
      )
      await visit(base)
      await root.getByTestId('header-location').click({ timeout: 30000 })
      const panel = root.getByTestId('location-panel')
      await panel.getByRole('button', { name: 'По регионам' }).click()
      await panel.getByRole('searchbox').fill('Тестовый край')
      await panel.getByRole('searchbox').press('Enter')
      await panel.getByRole('button', { name: 'Тестовый край' }).click()
      await panel.getByTestId('location-save').click()
      await expect(root.getByTestId('header-location')).toContainText('Тестовый край')
      await check()
    })
    test('права, перенос, защита формы и смена владельца', async ({ page }) => {
      const { visit, root, check } = await setup(page, design)
      await visit('/miniapps')
      await signInFromCatalog(page)
      await goTo(page, base + '/transfer')
      expect(await page.evaluate(() => history.state.back)).toBe('/miniapps')
      const prepare = root.getByTestId('transfer-prepare')
      await root
        .getByRole('button', { name: 'Разрешить доступ к аккаунту' })
        .click({ timeout: 30000 })
      await page.getByRole('button', { name: 'Разрешить', exact: true }).last().click()
      await expect(prepare).toBeVisible()
      const file = {
        format: 'barteron-transfer',
        version: 1,
        network: 'mainnet',
        owner: ME.address,
        favorites: [demoTxid('bike')],
        drafts: [],
        deals: [],
      }
      const input = root.locator('input[type=file]')
      await input.setInputFiles({
        name: 'barteron.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(file)),
      })
      await expect(root).toContainText(ME.address)
      await root.getByRole('button', { name: 'Отмена', exact: true }).click()
      const key = 'barteron:v1:mainnet:' + ME.address + ':'
      expect(await page.evaluate((k) => localStorage.getItem(k + 'like'), key)).toBeNull()
      for (let i = 0; i < 2; i++) {
        await input.setInputFiles({
          name: 'barteron.json',
          mimeType: 'application/json',
          buffer: Buffer.from(JSON.stringify(file)),
        })
        await root.getByTestId('transfer-confirm').click()
        await expect(root).toContainText('Перенос завершен')
      }
      expect(
        await page.evaluate((k) => JSON.parse(localStorage.getItem(k + 'like')!), key)
      ).toEqual(file.favorites)
      await goTo(page, base + '/barter/create')
      const caption = root.getByTestId('create-caption')
      await caption.fill('Тестовый черновик')
      const petal = page.getByTestId('miniapp-close')
      await petal.click()
      await root.getByTestId('draft-stay').click()
      await expect(caption).toHaveValue('Тестовый черновик')
      await page.evaluate(() => {
        const set = Storage.prototype.setItem
        Storage.prototype.setItem = function (k, v) {
          if (k.endsWith(':offer_draft') && !sessionStorage.getItem('fail-once')) {
            sessionStorage.setItem('fail-once', '1')
            throw new DOMException('Storage full', 'QuotaExceededError')
          }
          set.call(this, k, v)
        }
      })
      expect(
        await page.evaluate(async () =>
          (await import('/src/features/navigation/reload-guard.ts')).reloadBlocked()
        )
      ).toBe(true)
      await petal.click()
      await root.getByTestId('draft-save').click()
      await expect(root.getByRole('dialog').getByRole('alert')).toBeVisible()
      await root.getByTestId('draft-save').click()
      await expect(page).toHaveURL(/\/miniapps$/)
      await goTo(page, base + '/barter/create')
      await expect(caption).toHaveValue('Тестовый черновик')
      await caption.fill('Отмененная правка')
      await petal.click()
      await root.getByTestId('draft-discard').click()
      await expect(page).toHaveURL(/\/miniapps$/)
      await goTo(page, base + '/barter/create')
      await expect(caption).toHaveValue('Тестовый черновик')
      await page.evaluate(async () => {
        const { useAuthStore } = await import('/src/blockchain/store/auth-store.ts')
        useAuthStore().$patch({ isAuthenticated: false })
      })
      await expect(root).toContainText('В предпросмотре')
      await signInTestUser(page, { ...ME, address: 'PSecondUser11111111111111111111111' })
      await expect(caption).toHaveValue('')
      await signInTestUser(page)
      await expect(caption).toHaveValue('Тестовый черновик')
      const settings = await page.context().newPage()
      // Share the live session. prepareDesign would reset storage in both tabs.
      await useMockNode(settings, { profiles: [ME], posts: [], comments: [] })
      await settings.goto('/miniapps')
      await signInFromCatalog(settings)
      await goTo(settings, '/settings?tab=appPermissions')
      await settings
        .getByRole('group', { name: 'Barteron NextGen' })
        .getByRole('button', { name: 'Отозвать', exact: true })
        .click({ timeout: 30000 })
      await expect(settings.getByRole('group', { name: 'Barteron NextGen' })).toHaveCount(0)
      await settings.close()
      await expect(caption).toHaveCount(0)
      await expect(root).toContainText('В предпросмотре')
      await check()
    })
    for (const width of [1440, 390]) {
      test('магазин, поиск, объявление и возврат ' + width, async ({ page }) => {
        await page.setViewportSize({ width, height: 850 })
        const { visit, root, check } = await setup(page, design)
        const theme = width < 768 ? 'dark' : 'light'
        await page.addInitScript((value) => {
          if (window === top) localStorage.setItem('bastyon_theme', value)
        }, theme)
        await visit('/miniapps')
        const open = page.getByRole('button', { name: /Barteron NextGen.*Встроено.*Открыть/ })
        await open.click({ timeout: 30000 })
        await expect(root.getByTestId('offer-list')).toContainText(bike, { timeout: 30000 })
        await expect(root).toHaveAttribute('data-theme', theme)
        await check()
        if (width < 768) await root.getByTestId('mobile-search').click()
        const search = root.getByRole('searchbox').first()
        await search.fill('велосипед')
        await search.press('Enter')
        await expect(page).toHaveURL(/category\/search\?search=/)
        const results = page.url()
        const list = root.getByTestId('catalog').getByTestId('offer-list')
        const card = list.getByRole('link', { name: bike, exact: true })
        const href = new URL(results).hash.startsWith('#/') ? '#' + offer : offer
        await expect(card).toHaveAttribute('href', href)
        const second = list.locator('a[href*="/barter/"]').nth(1)
        const neighbor = await second.evaluate((el) => (el as HTMLAnchorElement).href)
        await card.click()
        await expect(page).toHaveURL(new RegExp(offer + '$'))
        await expect(root.getByRole('heading', { name: bike })).toBeVisible()
        await check()
        const nav = root.getByTestId('catalog-navigation')
        const back = nav.getByRole('button', { name: 'К результатам поиска' })
        await expect(back).toBeVisible()
        await root.evaluate((el) => (el.scrollTop = 480))
        const step = nav.getByRole('button', { name: 'Следующее объявление' })
        await expect(step).toBeInViewport()
        await step.click()
        await expect(page).toHaveURL(neighbor)
        await expect.poll(() => root.evaluate((el) => el.scrollTop)).toBe(0)
        await check()
        await back.click()
        await expect(page).toHaveURL(results)
        await expect(card).toBeVisible()
        await page.goForward()
        await expect(back).toBeVisible()
        await page.goBack()
        await expect(card).toBeVisible()
        await card.click()
        await expect(root.getByRole('heading', { name: bike })).toBeVisible()
        await page.getByTestId('miniapp-close').click()
        await page.getByRole('button', { name: 'Закрыть', exact: true }).last().click()
        await expect(page).toHaveURL(/\/miniapps$/)
        await expect(root).toHaveCount(0)
        await expect(open).toBeFocused()
      })
    }
    test('категория, окно поиска, назад, недоступная форма и неизвестный путь', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 820 })
      const { visit, root, check } = await setup(page, design)
      await visit(base + '/index.html')
      const mobile = root.getByTestId('mobile-search')
      await expect(mobile).toBeVisible({ timeout: 30000 })
      await goTo(page, base + '/category/1006')
      await expect(root.getByTestId('offer-list')).toContainText(bike)
      await page.goBack()
      await mobile.click()
      const dialog = root.getByRole('dialog')
      await expect(dialog).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await goTo(page, base + '/barter/create')
      await expect(root).toContainText('В предпросмотре')
      await root.getByRole('button', { name: 'К каталогу' }).click()
      await expect(mobile).toBeVisible()
      await mobile.click()
      await expect(dialog).toBeVisible()
      await page.goBack()
      await expect(dialog).toHaveCount(0)
      await expect(page).toHaveURL(new RegExp(base + '$'))
      await goTo(page, base + '/unknown')
      await expect(root.getByTestId('not-found')).toBeVisible()
      await page.setViewportSize({ width: 820, height: 390 })
      await check()
    })
    test('старая ссылка через обработчик PWA и холодная загрузка', async ({ page }) => {
      test.skip(process.env.E2E_ORBIT_CLIENT !== '1' && design === 'Orbit', 'Нужен основной клиент')
      const { visit, root, check } = await setup(page, design)
      const hex = Buffer.from('barter/' + demoTxid('bike')).toString('hex')
      const link = 'web+bastyon://application?id=barteron.pocketnet.app&p=' + hex
      await visit('/?deeplink=' + encodeURIComponent(link))
      await expect(page).toHaveURL(new RegExp(offer + '$'), { timeout: 30000 })
      await expect(root.getByRole('heading', { name: bike })).toBeVisible({ timeout: 15000 })
      // The title renders before the second batch of RPCs. Wait for the seller so
      // WebKit does not tear down the mocked cross-origin response mid-request.
      await expect(root.getByRole('link', { name: 'Илья Петров' }).first()).toBeVisible()
      await page.reload()
      await expect(root.getByRole('heading', { name: bike })).toBeVisible({ timeout: 15000 })
      await check()
      await page.keyboard.press('Escape')
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Закрыть', exact: true })
        .last()
        .click()
      await expect(page).toHaveURL(/\/$/)
    })
    test('10 открытий без оставшихся подписок и хранилищ', async ({ page }) => {
      const { visit, root, check } = await setup(page, design)
      await page.addInitScript(() => {
        const live = new Map<EventListenerOrEventListenerObject, string>()
        const events = EventTarget.prototype
        const add = events.addEventListener
        const remove = events.removeEventListener
        events.addEventListener = function (type, listener, options) {
          if (
            listener &&
            (this === window ||
              this === document ||
              this === window.visualViewport ||
              this instanceof MediaQueryList) &&
            /(?:packages|integrations)\/barteron\//.test(new Error().stack ?? '')
          )
            live.set(listener, type)
          add.call(this, type, listener, options)
        }
        events.removeEventListener = function (type, listener, options) {
          if (listener) live.delete(listener)
          remove.call(this, type, listener, options)
        }
        Object.assign(window, { marketSubscriptions: () => [...live.values()] })
      })
      await visit('/miniapps')
      const open = page.getByRole('button', { name: /Barteron NextGen.*Встроено.*Открыть/ })
      await expect(open).toBeVisible({ timeout: 30000 })
      for (let i = 0; i < 10; i++) {
        await open.click()
        await expect(root.getByTestId('offer-list')).toContainText(bike, { timeout: 20000 })
        await check()
        await page.goBack()
        await expect(open).toBeVisible()
        await expect
          .poll(() =>
            page.evaluate(() => {
              const app = (
                document.querySelector('#app') as unknown as {
                  __vue_app__: {
                    config: {
                      globalProperties: { $pinia: { state: { value: Record<string, unknown> } } }
                    }
                  }
                }
              ).__vue_app__
              const stores = Object.keys(app.config.globalProperties.$pinia.state.value).filter(
                (k) => k.startsWith('barteron:')
              )
              const listeners = (
                window as unknown as { marketSubscriptions: () => string[] }
              ).marketSubscriptions()
              return { stores, listeners }
            })
          )
          .toEqual({ stores: [], listeners: [] })
      }
    })
    test('прямая ссылка, профиль, защита действий и iframe другого сервиса', async ({ page }) => {
      const { visit, check, root } = await setup(page, design)
      await visit(offer + '?from=shelf&x=1&x=2#ads')
      await expect(root.getByRole('heading', { name: bike })).toBeVisible({ timeout: 30000 })
      await expect(page).toHaveURL(/\?x=1&x=2#ads$/)
      await goTo(page, base + '/profile/' + SELLERS.ilya + '#ads')
      await expect(root.getByTestId('profile')).toContainText(bike, { timeout: 15000 })
      await goTo(page, base + '/barter/safedeal?id=1&fee=5')
      await expect(root).toContainText('В предпросмотре')
      await check()
      await goTo(page, '/app/app.pocketnet.docs')
      await expect(root).toHaveCount(0)
      await expect(page.locator('iframe')).toHaveAttribute('src', /docs.pocketnet.app/)
      await expect(page.frameLocator('iframe').getByText('Demo docs')).toBeVisible()
      await goTo(page, base + '/help')
      await expect(root.locator('.shell')).toBeVisible()
      await check()
    })
  })
}

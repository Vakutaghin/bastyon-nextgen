import { expect, test } from '@playwright/test'
import { designs, goTo, prepareDesign, signInTestUser } from './support/designs'
import { ME } from './support/mock-album'

const old = { id: 'barteron.pocketnet.app', name: 'Barteron', scope: 'barteron.club' }
const demo = { id: 'demo.app', name: 'Demo Lab', scope: 'demo.example' }

for (const design of designs) {
  test(
    design + ' - обновление Barteron сохраняет одну кнопку и выбор разрешений',
    async ({ page }) => {
      test.setTimeout(120000)
      await page.setViewportSize({ width: 1440, height: 900 })
      const { visit, fits } = await prepareDesign(page, design, {
        profiles: [ME],
        posts: [],
        comments: [],
        apps: [old, demo],
      })
      // Состояние до переименования. В избранном старое имя, доступ к чату отозван.
      await page.addInitScript((app) => {
        if (window !== window.top || sessionStorage.getItem('legacy-fixture')) return
        sessionStorage.setItem('legacy-fixture', '1')
        const save = (key: string, value: unknown) =>
          localStorage.setItem('mini-apps:' + key, JSON.stringify(value))
        save('favorites', [{ ...app, icon: '', addedAt: 1 }])
        save('perms-index', [app.id])
        save('perms-seeded', { [app.id]: ['account', 'chat'] })
        save('perms:' + app.id, [
          {
            permission: 'account',
            state: 'granted',
            source: 'user',
            grantedAt: 1,
            origin: 'https://' + app.scope,
          },
        ])
      }, old)
      await page.route('https://barteron.club/**', (route) =>
        route.fulfill({
          contentType: 'text/html',
          headers: { 'Cross-Origin-Embedder-Policy': 'credentialless' },
          body: '<main>Test shop</main><script>parent.postMessage({event:"loaded"},"*")</script>',
        })
      )
      await visit('/')
      const main = page.getByRole('main')
      const pin = page.locator('button[title^="Barteron"]')
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(pin).toHaveCount(1, { timeout: 30000 })
        await expect(pin).toHaveAttribute('title', 'Barteron NextGen')
      }
      await goTo(page, '/miniapps')
      await expect(main.getByRole('button', { name: /Demo Lab/ })).toBeVisible({ timeout: 30000 })
      await expect(main.getByText(/^Barteron/)).toHaveCount(
        process.env.VITE_BARTERON_MODE === 'embedded' ? 1 : 0
      )
      await signInTestUser(page)
      await goTo(page, '/settings?tab=appPermissions')
      const grants = main.getByRole('group', { name: 'Barteron NextGen' })
      await expect(grants.getByRole('button', { name: 'Отозвать', exact: true })).toHaveCount(1)
      await expect(grants).toContainText('Аккаунт')
      await goTo(page, '/')
      await pin.click()
      await expect(page).toHaveURL(/\/app\/barteron\.pocketnet\.app$/, { timeout: 30000 })
      if (process.env.VITE_BARTERON_MODE === 'embedded') {
        await expect(page.locator('[data-barteron] .shell')).toBeVisible({ timeout: 30000 })
        await expect(page.locator('iframe')).toHaveCount(0)
      } else await expect(page.frameLocator('iframe').getByText('Test shop')).toBeVisible()
      await fits()
    }
  )
}

for (const design of designs) {
  test(design + ' - локальная карточка при задержке и отказе каталога', async ({ page }) => {
    test.skip(process.env.VITE_BARTERON_MODE !== 'embedded', 'Только предпросмотр этапа 05')
    test.setTimeout(120000)
    const { visit, fits } = await prepareDesign(page, design, {
      profiles: [ME],
      posts: [],
      comments: [],
      apps: [old, demo],
    })
    const hits: string[] = []
    await page.route('https://barteron.club/**', (route) => {
      hits.push(route.request().url())
      return route.abort()
    })
    let resume!: () => void
    const wait = new Promise<void>((resolve) => {
      resume = resolve
    })
    let offline = true
    await page.route(/\/rpc(?:-ex)?\/getapps(?:\?|$)/, async (route) => {
      if (route.request().method() === 'OPTIONS' || !offline) return route.fallback()
      await wait
      return route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: { result: 'error', error: 'offline' },
      })
    })
    await visit('/miniapps')
    const main = page.getByRole('main')
    const card = main.getByRole('button', { name: /Barteron NextGen.*Встроено.*Открыть/ })
    await expect(card).toBeVisible({ timeout: 30000 })
    await expect(card.locator('img')).toHaveAttribute('src', /b_icon\.png/)
    await expect(card.locator('button')).toHaveCount(0)
    await expect(main.getByText('Каталог пуст.')).toHaveCount(0)
    resume()
    const retry = main.getByRole('button', { name: 'Повторить', exact: true })
    await expect(retry).toBeVisible({ timeout: 30000 })
    await expect(card).toHaveCount(1)
    offline = false
    await retry.click()
    await expect(main.getByRole('button', { name: /Demo Lab/ })).toBeVisible({ timeout: 30000 })
    await expect(main.getByText(/^Barteron/)).toHaveCount(1)
    await main.getByRole('button', { name: 'Маркетплейсы' }).click()
    await page.setViewportSize({ width: 390, height: 840 })
    const search = main.getByPlaceholder('Поиск по приложениям…')
    await search.fill('музыка')
    await expect(card).toHaveCount(0)
    await search.fill('обмен')
    await expect(card).toBeVisible()
    await fits()
    expect(hits).toEqual([])
    await card.click()
    await expect(page).toHaveURL(/\/app\/barteron\.pocketnet\.app$/, { timeout: 30000 })
  })
}

for (const design of designs) {
  test(
    design + ' - общий поиск открывает канонический Barteron без сетевой регистрации',
    async ({ page }) => {
      test.skip(process.env.VITE_BARTERON_MODE !== 'embedded', 'Только предпросмотр этапа 05')
      test.setTimeout(90000)
      await page.setViewportSize({ width: 1440, height: 900 })
      const { visit } = await prepareDesign(page, design, {
        profiles: [ME],
        comments: [],
        posts: [],
        apps: [old, { ...old, id: 'f'.repeat(64) }, demo],
      })
      const icons: string[] = []
      await page.route('https://barteron.club/**', (route) => {
        if (route.request().resourceType() === 'image') icons.push(route.request().url())
        return route.fulfill({ contentType: 'text/html', body: '<main>Shop</main>' })
      })
      await visit('/')
      await expect(page.locator('button[title="Barteron NextGen"]')).toBeVisible({ timeout: 30000 })
      if (design === 'Orbit') await page.keyboard.press('/')
      const input =
        design === 'Orbit'
          ? page.getByRole('dialog', { name: 'Поиск', exact: true }).getByRole('searchbox')
          : page.getByPlaceholder('Поиск...', { exact: true })
      const hit = page.getByText(/Маркетплейс товаров и услуг/)
      for (const text of ['Barteron', 'обмен']) {
        await input.fill(text)
        await expect(hit).toHaveCount(1)
        await expect(page.getByText('Barteron', { exact: true })).toHaveCount(0)
      }
      await hit.click()
      await expect(page).toHaveURL(/\/app\/barteron\.pocketnet\.app$/, { timeout: 30000 })
      expect(icons).toEqual([])
    }
  )
}

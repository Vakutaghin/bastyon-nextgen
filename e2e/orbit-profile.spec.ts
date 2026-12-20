import { test, expect, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { patchStore } from './support/orbit-store'

const entry = '/src/designs/orbit/feed.html#/'
const reader = 'POrbitReader111111111111111111111'
const author = 'POrbitStudio111111111111111111111'
const visitor = 'POrbitVisitor11111111111111111111'
const skip = 'POrbitHidden111111111111111111111'
const pin = 'b'.repeat(64)
const txid = 'a'.repeat(64)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const bio = (page: Page) => page.getByTestId('profile-bio')

async function expectBioAbovePosts(page: Page) {
  const header = (await bio(page).boundingBox())!
  const tabs = (await page.getByTestId('profile-tabs').boundingBox())!
  expect(header.y + header.height).toBeLessThanOrEqual(tabs.y)
  expect(header.x).toBeCloseTo(tabs.x, 0)
  expect(header.width).toBeCloseTo(tabs.width, 0)
}

async function prepare(page: Page, width = 1440) {
  await page.setViewportSize({ width, height: 880 })
  await page.addInitScript(() => {
    localStorage.setItem('bastyon_locale', 'ru')
    localStorage.setItem('bastyon_page_width', 'limited')
  })
  await useMockNode(page, {
    profiles: [
      {
        address: author,
        name: 'Студия',
        reputation: 345.67,
        about: 'Заметки о природе и маршрутах. www.example.org',
        site: 'studio.example.org',
        subscribers: [reader, visitor, skip],
        blocking: [skip],
        badges: ['moderator'],
      },
      { address: reader, name: 'Маяк', reputation: 340 },
      { address: visitor, name: 'Путник', reputation: 15 },
      { address: skip, name: 'Скрытый' },
    ],
    posts: [
      { txid, address: author, caption: 'Дорога к морю', message: 'Начало маршрута', ago: 10 },
      { txid: 'f'.repeat(64), address: reader, message: 'Моя дорога', ago: 20 },
      ...Array.from({ length: 12 }, (_, i) => ({
        txid: (100 + i).toString().padStart(64, '0'),
        address: author,
        message: 'Остановка ' + (i + 1),
        ago: 50 + i,
      })),
      { txid: pin, address: author, message: 'Путеводитель по городу', ago: 300 },
    ],
    settings: {
      [author]: {
        pin,
        monetization: '',
        paidsubscription: 0,
        cover: 'https://cover.invalid/test.png',
      },
    },
    comments: [],
    subscribes: [visitor],
  })
  await page.route('https://cover.invalid/test.png', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="180"><rect width="800" height="180" fill="#4172e8"/><circle cx="570" cy="106" r="130" fill="#85c4ff"/></svg>',
    })
  )
}
async function login(page: Page, address = reader) {
  await patchStore(page, 'auth', {
    address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: { address, id: 1, name: 'Маяк', reputation: 340 },
  })
}
test('Вход из ленты, закрепление, поиск по автору и возврат из поста', async ({ page }) => {
  await prepare(page)
  await page.goto(entry)
  await page
    .locator('.post-card')
    .filter({ hasText: 'Дорога к морю' })
    .first()
    .getByRole('link', { name: /Студия/ })
    .click()
  await expect(page).toHaveURL(entry + author)
  await expect(page.getByTestId('post-pinned')).toBeVisible()
  await expect(bio(page).locator('.reputation')).toHaveText('Репутация 345')
  const card = page.locator('.post-card')
  await expect(card.first().locator('.rep')).toHaveText('Репутация 345')
  await expect(card.first().locator('.rep')).toHaveAttribute('title', 'Репутация 345')
  await expect(card.first()).toContainText('Путеводитель')
  const field = page.getByTestId('profile-search')
  await field.fill('дорога')
  await field.press('Enter')
  await expect(page).toHaveURL(/\?q=/)
  const results = page.getByTestId('profile-search-results')
  await expect(results.locator('.post-card')).toHaveCount(1)
  await expect(results).toContainText('Дорога к морю')
  await results.locator('a.open').click()
  await page.getByRole('dialog').getByRole('link', { name: 'Открыть отдельной страницей' }).click()
  await expect(page).toHaveURL(entry + 'post/' + txid)
  await page.goBack()
  await expect(field).toHaveValue('дорога')
  await expect(results).toContainText('Дорога к морю')
  await field.fill('самокат')
  await field.press('Enter')
  await expect(results).toContainText('Ничего не нашлось')
  await button(page, 'Очистить').click()
  await expect(page).toHaveURL(entry + author)
  await expect(card.first()).toContainText('Путеводитель')
})
test('Подписчики, исключения, сортировка, поиск и переход в пустой профиль', async ({ page }) => {
  await prepare(page, 390)
  await page.goto(entry + encodeURIComponent('Студия'))
  await bio(page)
    .getByRole('button', { name: /Подписчики/ })
    .click()
  const dialog = page.getByRole('dialog')
  const rows = dialog.getByTestId('relations-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('Путник')
  await dialog.getByRole('button', { name: 'По репутации' }).click()
  await expect(rows.first()).toContainText('Маяк')
  await dialog.getByTestId('relations-search').fill('пут')
  await expect(rows).toHaveCount(1)
  await rows.getByRole('link', { name: /Путник/ }).click()
  await expect(dialog).toBeHidden()
  await expect(bio(page)).toContainText('Путник')
  await expect(page.getByTestId('profile-feed')).toContainText('пока нет постов')
  await expect(page.getByTestId('profile-cover')).toHaveCount(0)
  await expect(page.getByTestId('post-pinned')).toHaveCount(0)
})
test('Свой профиль, ожидающий пост и смена аккаунта', async ({ page }) => {
  await prepare(page)
  await page.goto(entry + reader)
  await expect(bio(page)).toContainText('Маяк')
  await login(page)
  await expect(bio(page).getByRole('button', { name: 'Создать пост' })).toBeVisible()
  await expectBioAbovePosts(page)
  const pending = {
    address: reader,
    id: 'e'.repeat(64),
    createdAt: Date.now(),
    expiresAt: Date.now() + 100000,
    message: 'На проверке',
    caption: '',
    type: 'post',
    images: [],
    tags: [],
  }
  await patchStore(page, 'pending-posts', { pendingByAddress: { [reader]: [pending] } })
  await expect(page.getByTestId('post-tx-pending')).toBeVisible()
  await expect(page.locator('.post-card').first()).toContainText('На проверке')
  await patchStore(page, 'auth', { address: visitor, accountEpoch: 5 })
  await expect(page).toHaveURL(entry)
  await expect(page.getByTestId('post-tx-pending')).toHaveCount(0)
})
test('Поздние настройки не переносят обложку и закрепление на другого автора', async ({ page }) => {
  await prepare(page)
  let release!: () => void
  const hold = new Promise<void>((done) => {
    release = done
  })
  await page.route('**/getaccountsetting', async (route) => {
    if (route.request().postData()?.includes(author)) await hold
    await route.fallback()
  })
  const request = page.waitForRequest(
    (r) => r.url().endsWith('/getaccountsetting') && !!r.postData()?.includes(author)
  )
  await page.goto(entry + author)
  await request
  await expect(bio(page)).toContainText('Студия')
  await page.evaluate((id) => {
    location.hash = '/' + id
  }, reader)
  await expect(bio(page)).toContainText('Маяк')
  const done = page.waitForResponse(
    (r) => r.url().endsWith('/getaccountsetting') && !!r.request().postData()?.includes(author)
  )
  release()
  await done
  await expect(page.getByTestId('profile-feed')).toContainText('Моя дорога')
  await expect(page.getByTestId('profile-cover')).toHaveCount(0)
  await expect(page.getByTestId('post-pinned')).toHaveCount(0)
})
for (const width of [320, 390, 820, 1024, 1440])
  test('Шапка, темы, догрузка и возврат наверх на ширине ' + width, async ({ page }) => {
    await prepare(page, width)
    await page.goto(entry + author)
    await expect(page.getByTestId('profile-cover')).toBeVisible()
    await expect(bio(page)).toContainText('Заметки о природе')
    await expect(page.getByTestId('post-pinned')).toBeVisible()
    await expectBioAbovePosts(page)
    await expect(
      page.getByTestId('profile-tabs').getByRole('link', { name: 'Видео' })
    ).toHaveAttribute('href', '#/' + author + '?tab=video')
    expect(
      await page.getByTestId('profile-tabs').evaluate((el) => el.scrollWidth - el.clientWidth)
    ).toBeLessThanOrEqual(1)
    for (const mode of ['light', 'dark']) {
      await page.evaluate((theme) => (document.documentElement.dataset.theme = theme), mode)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width
      )
    }
    await bio(page).getByText('Подробнее', { exact: true }).click()
    await expect(bio(page).getByRole('link', { name: 'https://studio.example.org' })).toBeVisible()
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await expect(page.getByText('Остановка 12', { exact: true })).toBeVisible()
    await expect(page.locator('.post-card').filter({ hasText: 'Путеводитель' })).toHaveCount(1)
    await button(page, 'Наверх').click()
    await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(2)
  })
test('Подписки, меню отправки профиля и отмена блокировки без отправки транзакции', async ({
  page,
}) => {
  await prepare(page, 320)
  await page.goto(entry + author)
  await expect(bio(page)).toBeVisible()
  await login(page)
  const panel = bio(page)
  await expect(panel.getByRole('button', { name: 'Подписаться' })).toBeEnabled()
  await expect(panel.getByRole('link', { name: 'Начать чат' })).toHaveAttribute(
    'href',
    '/' + author + '?chat=1'
  )
  expect(
    await panel
      .locator('.actions')
      .evaluateAll(
        (rows) =>
          rows.length > 0 &&
          rows.every(
            (row) =>
              new Set([...row.children].map((child) => child.getBoundingClientRect().top)).size ===
              1
          )
      )
  ).toBe(true)
  await panel.getByRole('button', { name: /Подписки/ }).click()
  await expect(page.getByRole('dialog')).toContainText('Путник')
  await page.keyboard.press('Escape')
  await button(page, 'Поделиться профилем').click()
  await expect(page.getByRole('menuitem', { name: 'Скопировать ссылку' })).toBeVisible()
  await page.keyboard.press('Escape')
  await panel.getByText('Подробнее', { exact: true }).click()
  await panel.getByRole('button', { name: 'Заблокировать', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Заблокировать пользователя?' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel.getByRole('button', { name: 'Подписаться' })).toBeEnabled()
  await button(page, 'Меню аккаунта').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Профиль', exact: true }).click()
  await expect(page).toHaveURL(entry + reader)
  await expect(bio(page)).toContainText('Маяк')
})
test('Ник не найден, повтор загружает профиль и сохраняет поисковый запрос', async ({ page }) => {
  await prepare(page)
  let missing = true
  await page.route('**/getuseraddress', (route) =>
    missing && route.request().method() === 'POST'
      ? route.fulfill({
          status: 200,
          headers: { 'Access-Control-Allow-Origin': '*' },
          json: { result: 'success', data: [] },
        })
      : route.fallback()
  )
  await page.goto(entry + encodeURIComponent('Студия') + '?q=' + encodeURIComponent('дорога'))
  await expect(page.locator('main').getByRole('alert')).toContainText('Пользователь не найден')
  missing = false
  await page.locator('main').getByRole('alert').getByRole('button').click()
  await expect(page.getByTestId('profile-search-results')).toContainText('Дорога к морю')
})
test('Незавершенная регистрация без действий с публикациями', async ({ page }) => {
  await prepare(page)
  const pending = 'POrbitPending11111111111111111111'
  await page.goto(entry + author)
  await expect(bio(page)).toBeVisible()
  await patchStore(page, 'auth', {
    address: pending,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: null,
  })
  await page.evaluate((id) => {
    location.hash = '/' + id
  }, pending)
  await expect(page.locator('main')).toContainText('Регистрация в процессе')
  await expect(page.getByTestId('profile-feed')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Создать пост' })).toHaveCount(0)
})

test('Длинное описание, раскрытие, безопасные ссылки и ошибка обложки', async ({ page }) => {
  await prepare(page, 320)
  await page.route('https://cover.invalid/test.png', (route) => route.abort())
  await page.route('**/getuserprofile', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    await route.fulfill({
      status: 200,
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        result: 'success',
        data: [
          {
            address: author,
            id: 99,
            name: 'Дневник',
            a: '<em>Описание</em> ' + 'Путешествия '.repeat(28) + 'https://archive.example.org',
            content: { 200: 8, 201: 4, 207: 7 },
            s: 'javascript:void(0)',
          },
        ],
      },
    })
  })
  await page.goto(entry + author)
  const panel = bio(page)
  await expect(panel).toContainText('<em>Описание</em>')
  await expect(panel.locator('em')).toHaveCount(0)
  await expect(panel.locator('a[href^="javascript:"]')).toHaveCount(0)
  await expect(panel.getByTestId('profile-publications')).toContainText('12')
  await expect(panel.getByRole('link', { name: 'https://archive.example.org' })).toHaveCount(0)
  await panel.locator('.about button').click()
  await expect(panel.getByRole('link', { name: 'https://archive.example.org' })).toBeVisible()
  await expect(page.getByTestId('post-pinned')).toBeVisible()
  await expect(page.getByTestId('profile-cover')).toHaveCount(0)
})
test('Прямая ссылка на поиск загружает вторую страницу без повтора', async ({ page }) => {
  await prepare(page, 390)
  await page.goto(entry + author + '?q=' + encodeURIComponent('остановка'))
  const results = page.getByTestId('profile-search-results')
  await expect(results.locator('.post-card').first()).toBeVisible()
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  await expect(results.locator('.post-card')).toHaveCount(12)
  await expect(results).toContainText('Больше ничего не нашлось')
  await expect(page.getByTestId('post-pinned')).toHaveCount(0)
})

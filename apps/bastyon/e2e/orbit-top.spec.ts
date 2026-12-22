import { test, expect, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { patchStore } from './support/orbit-store'

const entry = '/src/designs/orbit/feed.html#/'
const heading = 'Топ аккаунтов'
const address = (index: number) => ('POrbitRank' + String(index).padStart(3, '0')).padEnd(34, 'x')
const profiles = Array.from({ length: 42 }, (_, i) => ({
  address: address(i + 1),
  name:
    [
      'Маяк',
      'Северный ветер',
      'Путник',
      'Карта мира',
      'Очень_длинное_имя_автора_для_узкого_экрана',
    ][i] ?? 'Студия ' + (i + 1),
  reputation: 9500 - i * 100,
  badges: i === 0 ? ['moderator'] : [],
  blocking: i === 2 ? [address(4)] : [],
}))
const list = (page: Page) => page.getByTestId('top-accounts')
const rows = (page: Page) => list(page).getByRole('listitem')
const filter = (page: Page) =>
  page.getByRole('textbox', { name: 'Найти в топе по имени или адресу' })

async function setup(page: Page, width = 1440) {
  await page.setViewportSize({ width, height: 820 })
  await page.addInitScript(() => {
    localStorage.setItem('bastyon_locale', 'ru')
    localStorage.setItem('bastyon_page_width', 'limited')
  })
  await useMockNode(page, { profiles, posts: [], comments: [], subscribes: [address(2)] })
  const source = { empty: false, requests: 0 }
  await page.route('**/getusersubscribers', async (route) => {
    const req = route.request()
    if (req.method() !== 'POST' || req.postDataJSON().parameters[1] !== 'reputation')
      return route.fallback()
    source.requests++
    const data = source.empty
      ? []
      : profiles.map((p) => ({ address: p.address, reputation: p.reputation * 10 }))
    await route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { result: 'success', data },
    })
  })
  return source
}
async function login(page: Page) {
  await patchStore(page, 'auth', {
    address: address(3),
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: { ...profiles[2], id: 3 },
  })
}
test('Без рекомендаций виджет показывает первые восемь профилей из общего топа', async ({
  page,
}) => {
  const source = await setup(page)
  const requested: string[] = []
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().endsWith('/getuserprofile')) {
      const addresses = req.postDataJSON().parameters[0] as string[]
      requested.push(...addresses.filter((a) => a.startsWith('POrbitRank')))
    }
  })
  await page.goto(entry)
  const suggestions = page.locator('aside .suggestion')
  await expect(suggestions).toHaveCount(8, { timeout: 20000 })
  await expect(suggestions.first()).toContainText('Маяк')
  await expect(suggestions.first().getByRole('link')).toHaveAttribute('href', '#/' + address(1))
  await expect(suggestions.last()).toContainText('Студия 8')
  expect(requested).toEqual(profiles.slice(0, 8).map((p) => p.address))
  const calls = source.requests
  await page.getByRole('link', { name: heading }).click()
  await expect(rows(page).first()).toContainText('Маяк')
  await expect(suggestions).toHaveCount(0)
  expect(source.requests).toBe(calls)
  expect(requested.filter((a) => a === address(1))).toHaveLength(1)
})

test('После входа в виджет не попадают свой адрес, подписки и заблокированные', async ({
  page,
}) => {
  const source = await setup(page, 390)
  await page.route('**/getrecommendedaccountbyaddress', (route) =>
    route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { error: { code: -32603, message: 'Recommendations unavailable' } },
    })
  )
  await page.goto(entry)
  await expect(page.getByRole('heading', { name: 'Лента' })).toBeVisible()
  await login(page)
  expect(source.requests).toBe(0)
  await page.getByRole('button', { name: 'Показать боковую панель' }).click()
  const suggestions = page.getByRole('dialog').locator('.suggestion')
  await expect(suggestions.first().getByRole('button', { name: 'Подписаться Маяк' })).toBeVisible()
  await expect(suggestions.nth(1)).toContainText(profiles[4]!.name)
  await expect(suggestions.last()).toContainText('Студия 11')
})

test('Переход из меню, склейка источников, догрузка, возврат из профиля и кеш', async ({
  page,
}) => {
  const source = await setup(page)
  await page.goto(entry)
  const menu = page.locator('aside nav').getByRole('button', { name: heading })
  await menu.click()
  await expect(page).toHaveURL(entry + 'top')
  await expect(menu).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: heading })).toBeVisible()
  await expect(rows(page)).toHaveCount(30)
  const first = rows(page).first()
  await expect(first).toContainText('Маяк')
  await expect(first).toContainText('9 500')
  await expect(first).toContainText('2 подписчика')
  await expect(first).toContainText('3 поста')
  await expect(first.getByRole('img', { name: 'Модератор' })).toBeVisible()
  await expect(list(page).getByRole('button')).toHaveCount(0)
  const calls = source.requests
  await rows(page).last().scrollIntoViewIfNeeded()
  await expect(rows(page)).toHaveCount(42)
  await rows(page)
    .last()
    .getByRole('link', { name: /Студия 42/ })
    .click()
  await expect(page.getByTestId('profile-bio')).toContainText('Студия 42')
  await page.goBack()
  await expect(rows(page)).toHaveCount(42)
  await expect(rows(page).last()).toBeInViewport()
  expect(source.requests).toBe(calls)
})
test('Рекомендации, поиск вне первой страницы, исходное место и восстановление фильтра', async ({
  page,
}) => {
  await setup(page)
  await page.goto(entry)
  await page.getByRole('link', { name: heading }).click()
  await page.getByRole('button', { name: 'Информация', exact: true }).click()
  await expect(page.getByText(/300 самых репутационных/)).toBeVisible()
  await filter(page).fill('@СТУДИЯ 38')
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first().locator('.rank')).toHaveText('38')
  await rows(page).first().getByRole('link').click()
  await expect(page.getByTestId('profile-bio')).toContainText('Студия 38')
  await page.goBack()
  await expect(filter(page)).toHaveValue('@СТУДИЯ 38')
  await filter(page).fill('porbitrank002')
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toContainText('Северный ветер')
  await filter(page).fill('несуществующий')
  await expect(page.getByText('В топе нет аккаунта с таким именем или адресом.')).toBeVisible()
  await filter(page).press('Escape')
  await expect(rows(page)).toHaveCount(30)
  await filter(page).blur()
  await page.keyboard.press('/')
  await expect(page.getByRole('dialog', { name: 'Поиск' })).toBeVisible()
})
for (const [design, path] of [
  ['Orbit', entry + 'top'],
  ['Classic', '/top'],
] as const) {
  test(
    design +
      ' - первая страница пришла после остальных имен, до этого нет ложного пустого результата',
    async ({ page }) => {
      await setup(page, 390)
      let release!: () => void
      const hold = new Promise<void>((ok) => {
        release = ok
      })
      let requests = 0
      await page.route('**/getuserprofile', async (route) => {
        if (route.request().postData()?.includes(address(1))) {
          requests++
          await hold
        }
        await route.fallback()
      })
      await page.goto(path)
      if (design === 'Classic')
        await page
          .getByRole('button', { name: 'Понятно' })
          .click({ timeout: 3000 })
          .catch(() => {})
      await expect(rows(page).nth(15)).toContainText('Студия 16')
      await filter(page).fill('студия 40')
      await expect(rows(page).first()).toContainText('Студия 40')
      await filter(page).fill('маяк')
      await expect(page.getByText(/Загружаю имена/)).toBeVisible()
      await expect(page.getByText(/В топе нет аккаунта/)).toHaveCount(0)
      release()
      await expect(rows(page).first()).toContainText('Маяк')
      expect(requests).toBe(1)
    }
  )
}
test('Повтор после пустого ответа с сохранением введенного запроса', async ({ page }) => {
  const source = await setup(page, 320)
  source.empty = true
  await page.goto(entry + 'top')
  await expect(page.locator('main').getByRole('alert')).toContainText('Не удалось собрать топ')
  await filter(page).fill('Студия 40')
  source.empty = false
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toContainText('Студия 40')
  await page.getByRole('button', { name: 'Очистить', exact: true }).click()
  await expect(rows(page)).toHaveCount(30)
})
test('При сбое одной пачки сохраняются остальные результаты и можно дозагрузить имена', async ({
  page,
}) => {
  await setup(page)
  let fail = true
  let readyRequests = 0
  await page.route('**/getuserprofile', async (route) => {
    const body = route.request().postData()
    if (body?.includes(address(13))) readyRequests++
    if (fail && body?.includes(address(38))) {
      return route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: { result: 'success', data: {} },
      })
    }
    return route.fallback()
  })
  await page.goto(entry + 'top')
  await expect(rows(page).nth(12)).toContainText('Студия 13')
  await filter(page).fill('Студия')
  const alert = page.locator('main').getByRole('alert')
  await expect(alert).toContainText('Не удалось загрузить профиль')
  await expect(rows(page).first()).toContainText('Студия 6')
  await filter(page).fill('Студия 38')
  await expect(page.getByText(/В топе нет аккаунта/)).toHaveCount(0)
  fail = false
  await alert.getByRole('button', { name: 'Повторить' }).click()
  await expect(rows(page).first()).toContainText('Студия 38')
  await expect(alert).toHaveCount(0)
  expect(readyRequests).toBe(1)
})

test('Телефон, свой аккаунт, подписка, отписка, разблокировка и смена сессии', async ({ page }) => {
  await setup(page, 390)
  await page.route(/\/actions\/user-relations-action\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
      window.actions=[]
      export async function subscribeUser(a){window.actions.push(['follow',a]);return 'follow'}
      export async function subscribeUserPrivate(){}
      export async function unsubscribeUser(a){window.actions.push(['leave',a]);return 'leave'}
      export async function blockUser(){}
      export async function unblockUser(a){window.actions.push(['unblock',a]);return 'unblock'}
    `,
    })
  )
  const actions = () => page.evaluate(() => (window as unknown as { actions: string[][] }).actions)
  await page.goto(entry)
  await page.getByRole('button', { name: 'Меню', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: heading }).click()
  await expect(rows(page).first()).toContainText('Маяк')
  await login(page)
  await expect(rows(page).nth(2).getByText('Вы', { exact: true })).toBeVisible()
  await expect(rows(page).nth(2).getByRole('button')).toHaveCount(0)
  const blocked = rows(page).nth(3).getByRole('button', { name: 'Разблокировать' })
  await expect(blocked).toBeVisible()
  for (const width of [320, 390, 820, 1024, 1440]) {
    await page.setViewportSize({ width, height: 820 })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width)
    expect(
      await rows(page)
        .nth(4)
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
    ).toBe(true)
  }
  const rightEdges = await list(page)
    .locator('.metric')
    .evaluateAll((items) =>
      items.slice(0, 4).map((el) => Math.round(el.getBoundingClientRect().right))
    )
  expect(new Set(rightEdges).size).toBe(1)
  await page.setViewportSize({ width: 390, height: 820 })
  await rows(page).first().getByRole('button', { name: 'Подписаться' }).click()
  await expect(rows(page).first().getByRole('button', { name: 'Вы подписаны' })).toBeVisible()
  await expect(page).toHaveURL(entry + 'top')
  const second = rows(page).nth(1).getByRole('button', { name: 'Вы подписаны' })
  await second.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Отмена' }).click()
  expect(await actions()).toEqual([['follow', address(1)]])
  await second.click()
  await dialog.getByRole('button', { name: 'Отписаться' }).click()
  await expect(rows(page).nth(1).getByRole('button', { name: 'Подписаться' })).toBeVisible()
  await blocked.click()
  await dialog.getByRole('button', { name: 'Разблокировать' }).click()
  await expect(blocked).toHaveCount(0)
  expect(await actions()).toEqual([
    ['follow', address(1)],
    ['leave', address(2)],
    ['unblock', address(4)],
  ])
  await rows(page).first().getByRole('button', { name: 'Вы подписаны' }).click()
  await expect(dialog).toBeVisible()
  await patchStore(page, 'auth', { address: address(5), accountEpoch: 5 })
  await expect(page).toHaveURL(entry)
  await expect(dialog).toHaveCount(0)
  expect(await actions()).toHaveLength(3)
})

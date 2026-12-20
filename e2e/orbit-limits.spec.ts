import { expect, test, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { ALICE, ME } from './support/mock-album'
import { patchStore } from './support/orbit-store'

test.use({ locale: 'ru-RU' })
const entry = '/src/designs/orbit/feed.html#/'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function open(page: Page, width: number, states: object[]) {
  await page.setViewportSize({ width, height: 850 })
  await useMockNode(page, { profiles: [ALICE, ME], posts: [], comments: [] })
  await page.route(/\/signatures\/api-signature\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: "export const generateApiSignature=()=>({signature:'test'});export const validateApiSignature=()=>({valid:true})",
    })
  )
  await page.route('**/getuserstate', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      json: { result: 'success', data: states },
    })
  )
  await page.goto(entry)
  await expect(page.getByRole('main')).toBeVisible({ timeout: 30000 })
  await patchStore(page, 'auth', {
    isAuthenticated: true,
    address: ALICE.address,
    authState: 'authenticated',
    userProfile: ALICE,
    keyPair: {},
  })
  await button(page, 'Меню аккаунта').click()
  await button(page, 'Лимиты').click()
  await expect(page).toHaveURL(/#\/limits$/)
}
const state = {
  address: ALICE.address,
  reputation: 35.5,
  trial: true,
  balance: 12345,
  post_unspent: 0,
  post_spent: 3,
  mod_flag_unspent: 2,
  mod_flag_spent: 1,
  complain_unspent: 20,
  video_unspent: 2,
  video_spent: 2,
  audio_unspent: 4,
  audio_spent: 0,
  score_unspent: 24,
  score_spent: 6,
  comment_unspent: 12,
  comment_spent: 1,
  comment_score_unspent: 42,
  comment_score_spent: 5,
  article_unspent: 1,
  article_spent: 2,
}
test('Все лимиты текущего адреса и переход в покупку без отправки транзакций', async ({ page }) => {
  await open(page, 1440, [{ ...state, address: ME.address, post_unspent: 99 }, state])
  await expect(page.locator('.stats strong').first()).toHaveText('35')
  await expect(page.locator('[data-limit]')).toHaveCount(8)
  await expect(page.locator('[data-limit="post"]')).toContainText('0 / 3')
  await expect(page.locator('[data-limit="mod_flag"]')).toContainText('2 / 3')
  await expect(page.getByTestId('limit-cta')).toContainText('репутации 100 или баланса 50 PKOIN')
  await page.route('**/market_chart?*', (route) => route.fulfill({ json: { prices: [] } }))
  await button(page, 'Увеличить лимиты').click()
  await expect(page).toHaveURL(/#\/wallets\?tab=buy$/)
  await expect(page.getByTestId('buy-address-value')).toHaveText(ALICE.address)
})
test('Пустой ответ, повтор, частичные данные и выход', async ({ page }) => {
  const states: object[] = []
  await open(page, 320, states)
  await expect(page.getByRole('main')).toContainText('Нет данных о лимитах')
  states.push({
    address: ALICE.address,
    post_unspent: 0,
    post_spent: 1,
    balance: 5000000000,
    reputation: 25,
    trial: false,
  })
  await button(page, 'Повторить').click()
  await expect(page.getByTestId('account-limits')).toContainText('Топ')
  await expect(page.getByTestId('limit-cta')).toHaveCount(0)
  await expect(button(page, 'Увеличить лимиты')).toHaveCount(0)
  await expect(page.locator('[data-limit="video"]')).toContainText('Нет данных')
  await expect(page.getByTestId('account-limits').locator('.stats strong').first()).toHaveText('25')
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  ).toBeLessThanOrEqual(1)
  await patchStore(page, 'auth', { isAuthenticated: false, address: null })
  await expect(page.getByTestId('account-limits')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/$/)
})
test('Статус и репутация видны и без счетчиков действий', async ({ page }) => {
  await open(page, 390, [{ address: ALICE.address, mode: 2, reputation: 0 }])
  const limits = page.getByTestId('account-limits')
  await expect(limits).toContainText('Pro')
  await expect(limits.locator('.stats strong').first()).toHaveText('0')
  await expect(limits.locator('[data-limit="post"]')).toContainText('Нет данных')
  await expect(page.getByTestId('limit-cta')).toHaveCount(0)
})

test('Гость не попадает на страницу лимитов', async ({ page }) => {
  await useMockNode(page, { profiles: [], posts: [], comments: [] })
  await page.goto(entry + 'limits')
  await expect(page).toHaveURL(/#\/$/, { timeout: 25000 })
  await expect(page.getByTestId('account-limits')).toHaveCount(0)
})

test('Pro, трансляции и обновление данных без перезапуска', async ({ page }) => {
  const states = [{ ...state, trial: false, mode: 2, stream_spent: 4, stream_unspent: 26 }]
  await open(page, 1024, states)
  await expect(page.getByTestId('account-limits')).toContainText('Pro')
  await expect(page.locator('[data-limit="stream"]')).toContainText('26 / 30')
  await expect(page.getByTestId('limit-cta')).toHaveCount(0)
  states[0]!.stream_spent++
  states[0]!.stream_unspent--
  await page.getByRole('main').getByRole('button', { name: 'Обновить', exact: true }).click()
  await expect(page.locator('[data-limit="stream"]')).toContainText('25 / 30')
})

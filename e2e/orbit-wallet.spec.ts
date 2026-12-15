import { test, expect, type Page, type Route } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { ALICE, ME, CORS } from './support/mock-album'
import { patchStore } from './support/orbit-store'

test.use({ locale: 'ru-RU' })
const entry = '/src/designs/orbit/feed.html#/'
const extra = 'ZMockExtra111111111111111111111111'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tab = (page: Page, name: string) =>
  page.getByTestId('wallet-tabs').getByRole('link', { name, exact: true })
const answer = (route: Route, data: unknown) =>
  route.fulfill({ headers: CORS, json: { result: 'success', data } })

async function setup(page: Page, width = 1440) {
  const mock = {
    extra: 2 as number | null,
    rate: 0.25 as number | null,
    history: [] as unknown[],
    calls: [] as number[],
  }
  await page.setViewportSize({ width, height: 880 })
  await useMockNode(page, { profiles: [ALICE, ME], posts: [], comments: [] })
  await page.addInitScript(
    ({ owner, extra }) => {
      localStorage.setItem('BST_ADDITIONAL_WALLETS_LIST', JSON.stringify({ [owner]: [extra] }))
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (value: string) => {
            sessionStorage.setItem('copied', value)
          },
        },
      })
      window.open = (url) => {
        sessionStorage.setItem('external', String(url))
        return null
      }
    },
    { owner: ALICE.address, extra }
  )
  await page.route(/\/signatures\/api-signature\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: "export const generateApiSignature=()=>({signature:'test'});export const validateApiSignature=()=>({valid:true})",
    })
  )
  await page.route('**/txunspent', (route) => {
    if (route.request().method() === 'OPTIONS') return answer(route, null)
    const addr = route.request().postDataJSON().parameters[0][0]
    const amount = addr === extra ? mock.extra : addr === ALICE.address ? 5 : 9
    return answer(route, amount == null ? null : [{ amount }])
  })
  await page.route('**/getaccountearning', (route) =>
    answer(route, [{ amountDonation: 1, amountTransfer: 250000000, amountLottery: 0 }])
  )
  await page.route('**/getaddresstransactions', (route) => {
    if (route.request().method() === 'OPTIONS') return answer(route, null)
    const skip = route.request().postDataJSON().parameters[2]
    mock.calls.push(skip)
    return answer(route, mock.history.slice(skip, skip + 30))
  })
  await page.route('**/market_chart?*', (route) => {
    const end = Date.now()
    const days = Number(new URL(route.request().url()).searchParams.get('days'))
    return route.fulfill({
      headers: CORS,
      json: {
        prices: mock.rate
          ? [
              [end - days * 86400000, 0.1],
              [end - 43200000, 0.2],
              [end, mock.rate],
            ]
          : [],
      },
    })
  })
  await page.goto(entry)
  await expect(page.getByRole('main')).toBeVisible({ timeout: 30000 })
  await patchStore(page, 'auth', {
    isAuthenticated: true,
    address: ALICE.address,
    authState: 'authenticated',
    userProfile: ALICE,
    keyPair: {},
  })
  return mock
}
async function openWallet(page: Page) {
  await button(page, 'Меню аккаунта').click()
  await button(page, 'Кошельки').click()
  await expect(page.getByTestId('wallet-summary')).toBeVisible()
}
async function fits(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  ).toBeLessThanOrEqual(1)
}

test('Обзор, ярлык, точный итог, частичный ответ и повтор', async ({ page }) => {
  const mock = await setup(page)
  await openWallet(page)
  const summary = page.getByTestId('wallet-summary')
  await expect(summary).toContainText('7 PKOIN')
  const wallet = page.getByTestId('additional-wallet')
  await expect(wallet).toContainText(extra)
  await wallet.getByRole('button').click()
  await page.getByRole('dialog').getByRole('textbox').fill('Копилка')
  await button(page, 'Сохранить').click()
  await expect(wallet).toContainText('Копилка')
  mock.extra = null
  await summary.getByRole('button', { name: 'Обновить' }).click()
  await expect(summary.getByRole('alert')).toBeVisible()
  await expect(summary).not.toContainText('7 PKOIN')
  await expect(summary).toContainText('5 PKOIN')
  mock.extra = 0.00000001
  await button(page, 'Повторить').click()
  await expect(summary).toContainText('5.00000001 PKOIN')
  await tab(page, 'Заработок').click()
  await expect(page.getByRole('main')).toContainText('0.00000001 PKOIN')
  await expect(page.getByRole('main')).toContainText('2.5 PKOIN')
  await tab(page, 'Балансы').click()
  await expect(wallet).toContainText('Копилка')
  await expect(tab(page, 'Переводы')).toHaveAttribute('href', /#\/wallets\?tab=transfers$/)
})
test('Телефон, получение только на основной адрес, QR, копирование, смена аккаунта и выход', async ({
  page,
}) => {
  await setup(page, 390)
  await button(page, 'Кошелёк').click()
  await button(page, 'Получение').click()
  const address = page.getByTestId('buy-address-value')
  await expect(address).toHaveText(ALICE.address)
  await expect(page.getByRole('dialog').locator('img')).toBeVisible()
  await page.getByTestId('buy-address-copy').click()
  await expect(page.getByTestId('buy-address-copy')).toHaveText('Скопировано')
  expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toBe(ALICE.address)
  await patchStore(page, 'auth', { address: ME.address, userProfile: ME })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByTestId('wallet-summary')).toContainText('9 PKOIN')
  await expect(page.getByRole('main')).not.toContainText(ALICE.address)
  await button(page, 'Получение').click()
  await expect(address).toHaveText(ME.address)
  await fits(page)
  await patchStore(page, 'auth', { isAuthenticated: false, address: null })
  await expect(page).toHaveURL(/#\/$/)
  await expect(address).toHaveCount(0)
})
test('История, догрузка, повтор транзакции, просмотр без потери места', async ({ page }) => {
  await page.routeWebSocket(/^wss?:\/\/(?!localhost)/, () => {})
  const mock = await setup(page, 1024)
  function payment(i: number) {
    return {
      txid: i.toString(16).padStart(64, '0'),
      type: 1,
      height: 900 - i,
      nTime: 1792000000 - i,
      vin: [{ address: ME.address, value: 1 }],
      vout: [{ n: 0, value: 0.1, scriptPubKey: { addresses: [ALICE.address], hex: '' } }],
    }
  }
  mock.history = [
    ...Array.from({ length: 30 }, (_, i) => payment(i)),
    payment(29),
    payment(30),
    payment(30),
  ]
  await openWallet(page)
  await tab(page, 'История').click()
  const rows = page.getByTestId('wallet-history').getByRole('link')
  await expect(rows).toHaveCount(30)
  await button(page, 'Загрузить ещё').click()
  await expect(rows).toHaveCount(31)
  expect(mock.calls).toEqual([0, 30])
  await rows.last().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText(payment(30).txid)
  await expect(dialog).toContainText('0.9 PKOIN')
  await dialog.locator('summary').first().click()
  await expect(dialog.getByRole('link', { name: ME.address })).toBeVisible()
  await button(page, 'Показать сырой JSON').click()
  await expect(dialog.locator('pre')).toContainText(payment(30).txid)
  await expect(
    dialog.getByRole('link', { name: 'Открыть в блокчейн-обозревателе' })
  ).toHaveAttribute('href', '#/explorer/tx/' + payment(30).txid)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(rows).toHaveCount(31)
  mock.history = []
  await patchStore(page, 'auth', { address: ME.address, userProfile: ME })
  await expect(rows).toHaveCount(0)
  await expect(page.getByTestId('wallet-history')).toContainText('Транзакций пока нет')
})
test('График, ввод в обе стороны, ошибка курса и повтор, обменники и объявления', async ({
  page,
}) => {
  const mock = await setup(page)
  await openWallet(page)
  await page.getByTestId('wallet-buy-link').click()
  const chart = page.getByTestId('pkoin-rate')
  const slider = chart.getByRole('slider')
  await expect(slider).toHaveAttribute('aria-valuetext', /0\.2500$/)
  await slider.press('ArrowLeft')
  await expect(slider).toHaveAttribute('aria-valuetext', /0\.2000$/)
  const pkoin = page.getByTestId('buy-calc-pkoin'),
    usd = page.getByTestId('buy-calc-usd')
  await expect(usd).toHaveValue('25')
  await pkoin.fill('10,4')
  await expect(usd).toHaveValue('2.6')
  await usd.fill('1')
  await expect(pkoin).toHaveValue('4')
  mock.rate = null
  await button(page, '7 дней').click()
  await expect(chart).toContainText('Нет данных по курсу')
  await expect(usd).toHaveCount(0)
  await expect(page.getByTestId('buy-address-value')).toHaveText(ALICE.address)
  mock.rate = 0.5
  await chart.getByRole('button', { name: 'Повторить' }).click()
  await expect(pkoin).toHaveValue('2')
  await expect(usd).toHaveValue('1')
  await expect(page.getByTestId('buy-exchange')).toHaveCount(2)
  await page.getByTestId('buy-exchange').first().click()
  expect(await page.evaluate(() => sessionStorage.getItem('external'))).toMatch(
    /^https:\/\/www\.tapbit\.com\/spot\/exchange\/PKOIN_USDT$/
  )
  await expect(page.getByTestId('buy-p2p-exchange')).toHaveAttribute('href', '#/app/p2p.pkoin.app')
  await expect(page.getByTestId('buy-risk')).toContainText('сеть не гарантирует')
  await page.getByTestId('buy-p2p-commerce').click()
  await expect(page).toHaveURL(/#\/search\?q=%23pkoin_commerce&type=posts$/)
  await page.goBack()
  await expect(page.getByTestId('buy-calc')).toBeVisible()
  await page.getByRole('link', { name: 'История переводов' }).click()
  await expect(page.getByTestId('wallet-history')).toContainText('Транзакций пока нет')
})
test('Узкий экран, смена адреса на покупке и отказ буфера обмена', async ({ page }) => {
  await setup(page, 320)
  await page.evaluate(() => {
    location.hash = '/wallets?tab=buy'
  })
  await expect(page.getByTestId('buy-calc')).toBeVisible()
  await expect(page.getByTestId('buy-address').locator('img')).toBeVisible()
  await fits(page)
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw Error('blocked')
    }
  })
  await page.getByTestId('buy-address-copy').click()
  await expect(page.getByTestId('buy-address').getByRole('alert')).toBeVisible()
  await patchStore(page, 'auth', { address: ME.address, userProfile: ME })
  await expect(page.getByTestId('buy-address-value')).toHaveText(ME.address)
  await expect(page.getByTestId('buy-address').getByRole('alert')).toHaveCount(0)
  await fits(page)
})
test('Гость не видит адресов и курса', async ({ page }) => {
  await useMockNode(page, { profiles: [], comments: [], posts: [] })
  await page.goto(entry + 'wallets?tab=buy')
  await expect(page).toHaveURL(/#\/$/, { timeout: 30000 })
  await expect(page.getByTestId('wallet-tabs')).toHaveCount(0)
})

test('Поздний ответ графика не меняет цену и результат расчета другого периода', async ({
  page,
}) => {
  await setup(page, 820)
  let release!: () => void
  const wait = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/market_chart?*days=7', async (route) => {
    await wait
    await route.fulfill({
      headers: CORS,
      json: {
        prices: [
          [1, 9],
          [2, 12],
        ],
      },
    })
  })
  await page.evaluate(() => {
    location.hash = '/wallets?tab=buy'
  })
  const usd = page.getByTestId('buy-calc-usd')
  await expect(usd).toHaveValue('25')
  const request = page.waitForRequest('**/market_chart?*days=7')
  await button(page, '7 дней').click()
  await request
  await button(page, '1 день').click()
  await expect(usd).toHaveValue('25')
  const complete = page.waitForResponse('**/market_chart?*days=7')
  release()
  await (await complete).finished()
  await expect(page.getByTestId('pkoin-rate')).toContainText('$0.2500')
  await expect(usd).toHaveValue('25')
  await fits(page)
})

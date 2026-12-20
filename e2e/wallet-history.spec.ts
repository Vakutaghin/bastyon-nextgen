import { test, expect, type Page, type Route } from '@playwright/test'
import { useMockNode, type MockNodeData } from './support/mock-node'
import { prepareDesign, signInTestUser } from './support/designs'
import { ME } from './support/mock-album'
import { p2pkhScript } from './support/p2pkh'

/**
 * Кошелёк: вкладки «История» и «Заработок» на подменной ноде. Ответы
 * `getaddresstransactions` той же формы, что у mainnet (22.10.2026): страница
 * внутри отсортирована по txid, порядок — в `rowNumber`. Первая страница —
 * одни свои комментарии без монет: раньше на ней история показывала
 * «Транзакций пока нет», а ещё раньше запрос `[адрес, -1, 30]` всегда
 * возвращал пусто.
 */

const MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

const DATA: MockNodeData = { profiles: [], posts: [], comments: [] }

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

const DONOR = 'PAmockDonor11111111111111111111111'
const STAKER = 'PAmockStaker1111111111111111111111'
const PAYER = 'PAmockPayer11111111111111111111111'
const TOP = 4_072_000
const PAGE = 30

interface Out {
  address: string
  value: number
  hex?: string
}

const opReturn = (text: string): Out => {
  const data = Buffer.from(text, 'utf8').toString('hex')
  return {
    address: '',
    value: 0,
    hex: `6a${(data.length / 2).toString(16).padStart(2, '0')}${data}`,
  }
}

function tx(
  txid: string,
  type: number,
  height: number,
  vin: { address: string; value: number }[],
  vout: Out[]
) {
  return {
    txid,
    type,
    height,
    blockHash: 'b'.repeat(64),
    nTime: 1_792_000_000 + height,
    vin: vin.map((i, n) => ({ txid: 'c'.repeat(64), vout: n, ...i })),
    vout: vout.map((o, n) => ({
      n,
      value: o.value,
      scriptPubKey: { addresses: [o.address], hex: o.hex ?? '' },
    })),
  }
}

/** Как отдаёт нода: rowNumber — порядок по высоте, сам список — по txid. */
function asNode(txs: ReturnType<typeof tx>[]) {
  return txs
    .map((t, rowNumber) => ({ ...t, rowNumber }))
    .sort((a, b) => a.txid.localeCompare(b.txid))
}

function pages(me: string) {
  const comments = Array.from({ length: PAGE }, (_, i) =>
    tx(
      (i * 7919).toString(16).padStart(64, '0'),
      204,
      TOP - i,
      [{ address: me, value: 1 }],
      [opReturn('comment'), { address: me, value: 1 }]
    )
  )
  const money = [
    tx(
      'd1'.repeat(32),
      204,
      TOP - 100,
      [{ address: DONOR, value: 1.1 }],
      [opReturn('comment'), { address: me, value: 1 }, { address: DONOR, value: 0.1 }]
    ),
    tx(
      'a2'.repeat(32),
      208,
      TOP - 110,
      [{ address: me, value: 7 }],
      [opReturn('contentBoost'), { address: me, value: 4.5 }]
    ),
    tx(
      'f3'.repeat(32),
      3,
      TOP - 120,
      [{ address: STAKER, value: 60 }],
      [
        { address: '', value: 0 },
        { address: STAKER, value: 59.97 },
        { address: me, value: 0.03125 },
      ]
    ),
    tx(
      '04'.repeat(32),
      1,
      TOP - 130,
      [{ address: PAYER, value: 100 }],
      [opReturn('a:monetization'), { address: me, value: 0.53 }, { address: PAYER, value: 99.4 }]
    ),
    tx(
      'e5'.repeat(32),
      1,
      TOP - 140,
      [{ address: me, value: 10 }],
      [
        { address: DONOR, value: 3 },
        { address: me, value: 6.99 },
      ]
    ),
  ]
  return { comments: asNode(comments), money: asNode(money) }
}

async function useHistoryNode(page: Page): Promise<unknown[][]> {
  const calls: unknown[][] = []
  const answer = (route: Route, data: unknown) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({ headers: CORS, json: { result: 'success', data } })

  await page.route(/\.pocketnet\.app:8899\/rpc(-ex)?\/getaddresstransactions/, (route) => {
    if (route.request().method() === 'OPTIONS') return answer(route, null)
    const params = route.request().postDataJSON().parameters as unknown[]
    calls.push(params)
    const { comments, money } = pages(params[0] as string)
    const skip = params[2] as number
    return answer(route, skip === 0 ? comments : skip === PAGE ? money : [])
  })
  await page.route(/\.pocketnet\.app:8899\/rpc(-ex)?\/gettransactions/, (route) => {
    if (route.request().method() === 'OPTIONS') return answer(route, null)
    const [ids] = route.request().postDataJSON().parameters as [string[]]
    const me = (calls[0]?.[0] as string) ?? ''
    const { comments, money } = pages(me)
    return answer(
      route,
      [...comments, ...money].filter((t) => ids.includes(t.txid))
    )
  })
  await page.route(/\.pocketnet\.app:8899\/rpc(-ex)?\/getaccountearning/, (route) => {
    if (route.request().method() === 'OPTIONS') return answer(route, null)
    const [address] = route.request().postDataJSON().parameters as [string]
    // Суммы аккаунта с mainnet, в сатоши.
    return answer(route, [
      {
        address,
        amountLottery: 114_583_334,
        amountDonation: 56_023_000_000,
        amountTransfer: 17_661_234_996,
      },
    ])
  })
  return calls
}

async function signIn(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Войти' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Вход в аккаунт' })
  await dialog.locator('input, textarea').first().fill(MNEMONIC)
  await dialog.getByRole('button', { name: 'Войти' }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
}

/** Переход без перезагрузки: сессия живёт в памяти страницы. */
async function goTo(page: Page, path: string): Promise<void> {
  await page.evaluate((to) => {
    const el = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: { globalProperties: { $router: { push: (p: string) => Promise<unknown> } } }
      }
    }
    return el.__vue_app__.config.globalProperties.$router.push(to)
  }, path)
}

test('Classic показывает последнюю выплату после пустой страницы и открывает именно ее', async ({
  page,
}) => {
  await useMockNode(page, DATA)
  await useHistoryNode(page)
  await page.goto('/')
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 10000 })
    .catch(() => {})
  await signIn(page)
  await goTo(page, '/monetization')
  const latest = page.getByTestId('latest-payout')
  await expect(latest).toContainText(/0[.,]53 PKOIN/)
  await expect(latest).toHaveAttribute('href', new RegExp('/explorer/tx/' + '04'.repeat(32)))
  await latest.click()
  await expect(page).toHaveURL(new RegExp('/explorer/tx/' + '04'.repeat(32)))
})

test('Classic - выплаты по страницам, повтор после ошибки, точный итог и обновление', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 360, height: 800 })
  const { visit, fits } = await prepareDesign(page, 'Classic', { ...DATA, profiles: [ME] })
  const payout = (n: number, amount: number, marker = 'a:monetization') =>
    tx(
      (100 - n).toString(16).padStart(64, '0'),
      1,
      TOP - n,
      [{ address: PAYER, value: 9 }],
      [opReturn(marker), { address: DONOR, value: 6 }, { address: ME.address, value: amount }]
    )
  const first = Array.from({ length: PAGE }, (_, i) =>
    payout(i, 0.1, i < 10 ? 'a:monetization' : 'a:donate')
  )
  const last = payout(PAGE, 0.00000001)
  let retry = false
  let empty = false
  await page.route('**/getaddresstransactions', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    const [, , skip] = r.request().postDataJSON().parameters
    if (skip === PAGE && !retry) {
      retry = true
      return r.fulfill({ headers: CORS, json: { result: 'success', data: null } })
    }
    const data = empty ? [] : skip === 0 ? asNode(first) : asNode([first[0]!, last])
    return r.fulfill({ headers: CORS, json: { result: 'success', data } })
  })
  await visit('/monetization')
  await expect(page.getByTestId('monetization-help')).toBeVisible({ timeout: 30000 })
  const history = page.getByTestId('payout-history')
  await expect(history).toHaveCount(0)
  await signInTestUser(page)
  const rows = history.getByRole('listitem')
  const total = history.getByTestId('payout-total')
  await expect(rows).toHaveCount(10)
  await expect(total).toContainText('(10)')
  await expect(total).toContainText('1 PKOIN')
  await expect(rows.first().getByRole('link')).toHaveAttribute('href', new RegExp(first[0]!.txid))
  await history.getByRole('button', { name: 'Загрузить ещё' }).click()
  await expect(history.getByRole('alert')).toBeVisible()
  await expect(rows).toHaveCount(10)
  await history.getByRole('button', { name: /повторить/i }).click()
  await expect(rows).toHaveCount(11)
  await expect(total).toContainText(/1[.,]00000001 PKOIN/)
  await expect(rows.last().getByRole('link')).toHaveAttribute('href', new RegExp(last.txid))
  await expect(history.getByRole('alert')).toHaveCount(0)
  await fits()
  empty = true
  await history.getByRole('button', { name: 'Обновить' }).click()
  await expect(history).toContainText('Выплат пока нет.')
  await expect(total).toHaveCount(0)
  await expect(rows).toHaveCount(0)
})

test('история кошелька: движения монет, метки, порядок и страницы ноды', async ({ page }) => {
  test.setTimeout(90_000)
  await useMockNode(page, DATA)
  const calls = await useHistoryNode(page)
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await signIn(page)
  await goTo(page, '/wallets')

  await page.getByRole('button', { name: 'История', exact: true }).click()
  const rows = page.locator('a[href*="/explorer/tx/"]')
  await expect(rows).toHaveCount(5, { timeout: 20_000 })
  await expect(page.getByText('Транзакций пока нет')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Загрузить ещё' })).toHaveCount(0)

  // От новых к старым, с метками и суммами.
  await expect(rows.nth(0)).toContainText('Получено')
  await expect(rows.nth(0)).toContainText('С комментарием')
  await expect(rows.nth(0)).toContainText('+1 PKOIN')
  await expect(rows.nth(1)).toContainText('Отправлено')
  await expect(rows.nth(1)).toContainText('Буст')
  await expect(rows.nth(1)).toContainText('−2.5 PKOIN')
  await expect(rows.nth(2)).toContainText('Лотерея')
  await expect(rows.nth(2)).toContainText('+0.03125 PKOIN')
  await expect(rows.nth(3)).toContainText('Монетизация')
  await expect(rows.nth(3)).toContainText('+0.53 PKOIN')
  await expect(rows.nth(4)).toContainText('Отправлено')
  await expect(rows.nth(4)).toContainText('−3 PKOIN')

  // Запросы — в формате ноды: верхний блок, сколько пропустить, размер,
  // направление, типы с движением монет. Вторая страница — под верхним блоком
  // первой, сама, без «Загрузить ещё».
  const me = calls[0]![0]
  expect(calls).toEqual([
    [me, 999_999_999, 0, PAGE, 0, [1, 2, 3, 204, 208]],
    [me, TOP, PAGE, PAGE, 0, [1, 2, 3, 204, 208]],
  ])

  // Операция — в окне «В блокчейне» поверх истории, страница та же.
  await rows.nth(1).click()
  const dialog = page.getByRole('dialog', { name: /В блокчейне/ })
  await expect(dialog).toContainText('a2'.repeat(32))
  await expect(dialog).toContainText('BoostContent')
  expect(new URL(page.url()).pathname).toBe('/wallets')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(rows).toHaveCount(5)

  await page.getByRole('button', { name: 'Заработок', exact: true }).click()
  await expect(page.getByText('Заработок аккаунта')).toBeVisible()
  await expect(page.getByText('1.14583334')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('560.23')).toBeVisible()
  await expect(page.getByText('176.61234996')).toBeVisible()
})

test('Classic - подтверждение перевода, отмена с сохранением полей и повтор', async ({ page }) => {
  await useMockNode(page, DATA)
  const recipient = 'PUUAaAByj6BEey5CSYxJoGXr1KishVyC3A'
  const transfers: unknown[][] = []
  await page.route('**/txunspent', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const address = route.request().postDataJSON().parameters[0][0]
    return route.fulfill({
      headers: CORS,
      json: {
        result: 'success',
        data: [
          {
            amount: 5,
            txid: 'e'.repeat(64),
            vout: 0,
            confirmations: 120,
            address,
            scriptPubKey: p2pkhScript(address),
          },
        ],
      },
    })
  })
  await page.route('**/sendrawtransactionwithmessage', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    transfers.push(route.request().postDataJSON().parameters)
    return route.fulfill({ headers: CORS, json: { result: 'success', data: 'd'.repeat(64) } })
  })
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5000 })
    .catch(() => {})
  await signIn(page)
  await goTo(page, '/wallets?tab=transfers')
  const address = page.locator('#wallet-transfer-receiver')
  await address.fill(recipient)
  await page.locator('#wallet-transfer-amount').fill('1,25')
  const check = page.getByRole('button', { name: 'Проверить перевод' })
  await check.click()
  const review = page.getByRole('group', { name: 'Подтверждение платежа' })
  await expect(review).toContainText('1.24999 PKOIN')
  await review.getByRole('button', { name: 'Отмена' }).click()
  await expect(address).toHaveValue(recipient)
  expect(transfers).toHaveLength(0)
  await check.click()
  await review.getByRole('button', { name: 'Подтвердить' }).click()
  await expect(page.getByText(/Перевод отправлен/).first()).toBeVisible({ timeout: 15000 })
  expect(transfers).toHaveLength(1)
})

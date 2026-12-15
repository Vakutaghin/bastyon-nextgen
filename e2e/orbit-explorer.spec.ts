import { expect, test, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { tip, hash, id, reply, transfer, useExplorer } from './support/mock-explorer'
import { ALICE, ME } from './support/mock-album'

const entry = '/src/designs/orbit/feed.html#/explorer'
const app = (page: Page) => page.getByTestId('explorer')
const btn = (page: Page, name: string) => app(page).getByRole('button', { name, exact: true })
const input = (page: Page) => app(page).getByPlaceholder('Хеш блока, txid, адрес или высота')

async function setup(page: Page, width = 1440) {
  await page.setViewportSize({ width, height: 900 })
  await useMockNode(page, { profiles: [ALICE, ME], posts: [], comments: [] })
  return useExplorer(page)
}
test('Простой обзор, подробный график, таблица и сохранение режима', async ({ page }) => {
  const calls = await setup(page, 390)
  await page.goto(entry)
  const list = page.getByTestId('latest-blocks').locator('.entry')
  await expect(list).toHaveCount(6)
  expect(calls.stats).toBe(0)
  await expect(app(page).getByRole('link', { name: 'Оценка поста' })).toHaveCount(6)
  await expect(list.first()).toContainText(tip.toLocaleString('en-US'))
  await btn(page, 'Подробный').click()
  await expect(list).toHaveCount(20)
  await expect(app(page)).toContainText('0.1-test')
  await expect(app(page)).toContainText('UpvoteShare')
  const chart = page.getByTestId('chain-activity')
  const plot = chart.getByRole('img')
  await expect(plot.locator('path.layer').first()).toBeVisible({ timeout: 30000 })
  const colors = await plot
    .locator('path.layer')
    .evaluateAll((layers) => layers.map((layer) => getComputedStyle(layer).fill))
  expect(new Set(colors).size).toBe(7)
  await plot.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(chart.locator('.values')).toBeVisible()
  await chart.getByRole('button', { name: 'Таблица' }).click()
  await expect(chart.locator('tbody tr').first()).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true)
  await list.first().getByRole('link').first().click()
  await expect(page.getByTestId('block').locator('.facts')).toContainText('1d00ffff')
  await page.reload()
  await expect(btn(page, 'Подробный')).toHaveAttribute('aria-pressed', 'true')
  await btn(page, 'Простой').click()
  await expect(page.getByTestId('block').locator('.facts')).not.toContainText('1d00ffff')
  await btn(page, 'Показать сырой JSON').click()
  await expect(page.getByTestId('block').locator('pre')).toContainText('1d00ffff')
})
test('Высота, канонический хеш, догрузка, смена блока и недавние просмотры', async ({ page }) => {
  const calls = await setup(page)
  await page.goto(entry)
  await input(page).fill(String(tip))
  await input(page).press('Enter')
  await expect(page).toHaveURL(entry + '/block/' + hash(tip))
  expect(calls.blocks).toEqual([['', tip]])
  const list = page.getByTestId('block-transactions')
  await expect(list.locator('.entry')).toHaveCount(50)
  await expect(list.getByRole('link').first()).toHaveAttribute('href', '#/explorer/tx/' + id)
  await list.getByRole('button', { name: /Загрузить/ }).click()
  await expect(list.locator('.entry')).toHaveCount(52)
  let release!: () => void
  calls.wait = new Promise<void>((r) => {
    release = r
  })
  await app(page).getByRole('link', { name: 'Предыдущий' }).click()
  await expect(page).toHaveURL(entry + '/block/' + hash(tip - 1))
  await expect(list.locator('.entry')).toHaveCount(0)
  release()
  await expect(list.locator('.entry')).toHaveCount(1)
  await input(page).focus()
  await expect(app(page).locator('.history .entry')).toHaveCount(2)
  await btn(page, 'Убрать из истории').first().click()
  await expect(app(page).locator('.history .entry')).toHaveCount(1)
  await btn(page, 'Очистить').click()
  await expect(app(page).locator('.history')).toHaveCount(0)
})
test('Поиск TX, данные голоса, ссылки, копирование, входы, выходы и JSON на 320 px', async ({
  page,
}) => {
  const calls = await setup(page, 320)
  await page.goto(entry)
  await input(page).fill(id.toUpperCase())
  expect(calls.hashes).toEqual([])
  await input(page).press('Enter')
  await expect(page).toHaveURL(entry + '/tx/' + id)
  const tx = page.getByTestId('transaction')
  await expect(tx).toContainText('4/5')
  await expect(tx).toContainText('0.05 PKOIN')
  await expect(tx.getByRole('link', { name: 'К посту' })).toHaveAttribute(
    'href',
    '#/post/' + hash(17)
  )
  await btn(page, 'Копировать ' + id).click()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('copy'))).toBe(id)
  await btn(page, 'Подробный').click()
  await expect(tx.locator('details[open]')).toHaveCount(2)
  await expect(tx.locator('details').last().getByRole('link')).toHaveCount(2)
  await btn(page, 'Показать сырой JSON').click()
  await expect(tx.locator('pre')).toContainText(id)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await tx.getByRole('link', { name: '#' + tip }).click()
  await expect(page.getByTestId('block')).toContainText(hash(tip))
})
test('Запоздалый поиск, неизвестная строка, ответ о чужой транзакции и повтор', async ({
  page,
}) => {
  const calls = await setup(page)
  let release!: () => void
  calls.wait = new Promise<void>((r) => {
    release = r
  })
  await page.goto(entry)
  await input(page).fill(id)
  await input(page).press('Enter')
  await expect.poll(() => calls.hashes.length).toBe(1)
  await input(page).fill('invalid')
  release()
  await input(page).press('Enter')
  await expect(app(page).getByRole('alert')).toContainText('Проверьте формат')
  calls.wrong = true
  await input(page).fill(id)
  await input(page).press('Enter')
  const tx = page.getByTestId('transaction')
  await expect(tx.getByRole('alert')).toBeVisible()
  await expect(tx).not.toContainText(hash(144))
  calls.wrong = false
  await btn(page, 'Попробовать снова').click()
  await expect(tx).toContainText('4/5')
  await page.goto(entry + '/tx/' + hash(95))
  await tx.locator('summary').last().click()
  await expect(tx).toContainText('hello')
})

test('Кошельки, адрес, QR, повтор второй страницы и смена адреса', async ({ page }) => {
  test.setTimeout(90000)
  await setup(page, 320)
  const cursors: number[][] = []
  let fail = true
  await page.route(/\/rpc\/getaddress(info|transactions)$/, (r) => {
    if (r.request().method() === 'OPTIONS') return r.fallback()
    const [address, top, skip, size] = r.request().postDataJSON().parameters
    if (r.request().url().endsWith('info'))
      return reply(r, { balance: address === ALICE.address ? 12.5 : 2, lastChange: tip })
    if (address !== ALICE.address) return reply(r, [])
    cursors.push([top, skip, size])
    if (skip && fail) return reply(r, null)
    return reply(
      r,
      Array.from({ length: skip ? 2 : size }, (_, i) => transfer(tip - 1, skip + i)).reverse()
    )
  })
  await page.goto(entry + '/wallets')
  const link = 'a[href="#/explorer/address/' + ALICE.address + '"]'
  await expect(page.getByTestId('large-wallets').locator(link)).toBeVisible({ timeout: 30000 })
  await page.getByTestId('active-addresses').locator(link).click()
  await expect(page).toHaveURL(entry + '/address/' + ALICE.address)
  const summary = page.getByTestId('chain-address')
  await expect(summary).toContainText('12.5 PKOIN')
  await summary.getByRole('button', { name: 'QR' }).click()
  await expect(page.getByRole('dialog').getByRole('img')).toHaveAttribute('alt', ALICE.address)
  await page.keyboard.press('Escape')
  const rows = page.getByTestId('address-txs').locator('.entry')
  await expect(rows).toHaveCount(25)
  await expect(rows.first()).toContainText('+1.95 PKOIN')
  await expect(rows.first().getByRole('link').first()).toHaveAttribute(
    'href',
    '#/explorer/tx/' + transfer(tip - 1, 0).txid
  )
  await btn(page, 'Загрузить ещё').click()
  await expect(page.getByTestId('address-txs').getByRole('alert')).toBeVisible()
  await expect(rows).toHaveCount(25)
  fail = false
  await btn(page, 'Попробовать снова').click()
  await expect(rows).toHaveCount(27)
  expect(cursors[cursors.length - 1]).toEqual([tip - 1, 25, 25])
  await summary.getByRole('button', { name: 'В блокчейне' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('link', { name: 'Открыть в блокчейн-обозревателе' }).click()
  await expect(dialog).toBeHidden()
  await expect(rows).toHaveCount(27)
  await btn(page, 'Подробный').click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.goto(entry + '/address/' + ME.address)
  await expect(summary).toContainText('2 PKOIN')
  await expect(rows).toHaveCount(0)
  await expect(summary.getByRole('link', { name: 'Открыть профиль' })).toHaveAttribute(
    'href',
    '#/' + ME.address
  )
})

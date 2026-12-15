import { test, expect, type Page } from '@playwright/test'
import { useMockNode, type MockNodeData } from './support/mock-node'

/**
 * Вкладка «Сеть» «Блокчейн-обозревателя» на подменной ноде: сеть опрашивается
 * только по кнопке, обход проходит от нод пула прокси к их соседям, карта
 * остаётся после перезагрузки. Страны — из встроенной таблицы: 5.9.x.x —
 * Германия (Hetzner), 95.31.x.x — Россия, 8.8.8.8 — США.
 */

const DATA: MockNodeData = {
  profiles: [],
  posts: [],
  comments: [],
  network: {
    pool: ['5.9.10.10', '95.31.45.162'],
    clients: 120,
    peers: {
      '5.9.10.10': [
        { addr: '95.31.45.162:37070' },
        { addr: '8.8.8.8:37070' },
        { addr: '188.170.1.1:51000', inbound: true },
      ],
      '95.31.45.162': [{ addr: '5.9.10.10:37070' }, { addr: '8.8.8.8:37070', version: '0.22.20' }],
      '8.8.8.8': [{ addr: '5.9.10.10:51001', inbound: true }],
    },
  },
}

async function open(page: Page, path: string) {
  await useMockNode(page, DATA)
  await page.goto(path)
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
}

function countSurveys(page: Page): () => number {
  let n = 0
  page.on('request', (req) => {
    if (/\/rpc\/getpeerinfo$/.test(req.url())) n++
  })
  return () => n
}

test('сеть опрашивается только по кнопке; карта собирается и переживает перезагрузку', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const surveys = countSurveys(page)
  await open(page, '/explorer/network')

  await expect(page.getByRole('heading', { name: 'Блокчейн-обозреватель' })).toBeVisible({
    timeout: 20_000,
  })
  await expect(page.getByText('Карта сети ещё не собрана')).toBeVisible()
  await page.waitForTimeout(1500)
  expect(surveys()).toBe(0)

  await page.getByRole('button', { name: 'Собрать карту сети' }).first().click()
  const status = page.getByRole('status').filter({ hasText: /Карта собрана/ })
  await expect(status).toBeVisible({ timeout: 30_000 })
  // Трое открытых ответили, ноду за роутером не спрашивали.
  await expect(status).toContainText('опрошено нод — 3, ответили — 3')
  expect(surveys()).toBe(3)

  const nodesTile = page
    .locator('div')
    .filter({ hasText: /^Нод в сети/ })
    .first()
  await expect(nodesTile).toContainText('4')
  await expect(page.getByText('приложений: 120').first()).toBeVisible()
  await expect(page.getByRole('button', { name: /Германия/ }).first()).toBeVisible()

  // Строка таблицы открывает карточку ноды на схеме.
  await page.getByRole('row', { name: /8\.8\.8\.8/ }).click()
  const card = page.getByRole('complementary', { name: '8.8.8.8' })
  await expect(card).toBeVisible()
  await expect(card).toContainText('Полная нода')
  await expect(card).toContainText('0.22.21')
  await page.locator('li[role="button"]').filter({ hasText: 'Германия' }).click()
  await expect(card).toBeHidden()
  await expect(page.getByRole('row', { name: /8\.8\.8\.8/ })).toHaveCount(0)

  // Следующее открытие — та же карта сразу и без новых запросов.
  await page.reload()
  await expect(page.getByRole('status').filter({ hasText: /Карта собрана/ })).toBeVisible({
    timeout: 20_000,
  })
  await expect(page.getByRole('row', { name: /188\.170\.1\.1/ })).toContainText('за роутером')
  expect(surveys()).toBe(3)
})

test('прежняя страница «Пиры сети» открывает вкладку «Сеть»', async ({ page }) => {
  await open(page, '/explorer/peers')
  await expect(page).toHaveURL(/\/explorer\/network$/)
  await expect(page.getByRole('link', { name: 'Сеть' }).first()).toHaveAttribute(
    'aria-current',
    'page'
  )
})

test('Orbit - ручной сбор сети, фильтры, узел на графе и закрепление ноды', async ({ page }) => {
  test.setTimeout(90000)
  const surveys = countSurveys(page)
  await page.setViewportSize({ width: 390, height: 890 })
  await useMockNode(page, DATA)
  await page.goto('/src/designs/orbit/feed.html#/explorer/peers')
  const net = page.getByTestId('chain-network')
  await expect(net).toBeVisible({ timeout: 30000 })
  expect(surveys()).toBe(0)
  await net.getByRole('button', { name: 'Собрать карту сети' }).click()
  await expect(net.getByRole('status')).toContainText('Карта собрана', { timeout: 30000 })
  expect(surveys()).toBe(3)
  const graph = page.getByTestId('topology')
  await graph.getByRole('radio', { name: 'Свободно' }).click()
  await graph.getByRole('radio', { name: 'Версия' }).click()
  const table = page.getByTestId('explorer').getByRole('table')
  await expect(table.locator('tbody tr')).toHaveCount(4)
  await page.getByRole('button', { name: 'В пулах прокси' }).click()
  await expect(table.locator('tbody tr')).toHaveCount(2)
  await page.getByRole('button', { name: 'В пулах прокси' }).click()
  await page.getByPlaceholder('Адрес, страна или версия').fill('8.8.8.8')
  await expect(table.locator('tbody tr')).toHaveCount(1)
  await table.locator('tbody tr').first().press('Enter')
  await expect(graph.getByRole('complementary', { name: '8.8.8.8' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(graph.getByRole('complementary')).toHaveCount(0)
  await table.locator('tbody tr').first().press('Enter')
  await expect(graph.getByRole('complementary', { name: '8.8.8.8' })).toBeVisible()
  await page.locator('li[role="button"]').filter({ hasText: 'Германия' }).click()
  await expect(graph.getByRole('complementary')).toHaveCount(0)
  await expect(table.locator('tbody tr')).toHaveCount(0)
  const help = net.locator('.facts button').first()
  await help.click()
  const dialog = page.getByRole('dialog', { name: 'Сеть' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText((await help.getAttribute('aria-label'))!)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  const proxies = page.getByTestId('network-proxies')
  await expect(proxies.locator('ul')).toBeHidden()
  await proxies.locator('summary').click()
  await expect(proxies.locator('ul')).toBeVisible()
  const options = page.locator('input[name="explorer-node"]')
  await options.nth(1).check()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('explorer-preferred-node')))
    .toBeTruthy()
  await page.reload()
  await expect(options.nth(1)).toBeChecked()
  await options.first().check()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('explorer-preferred-node')))
    .toBeNull()
  expect(surveys()).toBe(3)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

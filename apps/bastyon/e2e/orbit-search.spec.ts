import { test, expect, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { HEIGHT } from './support/mock-node-rpc'
import { patchStore } from './support/orbit-store'

const entry = '/src/designs/orbit/feed.html#/'
const address = 'POrbitGarden111111111111111111111'
const id = 'a'.repeat(64)
const linked = 'b'.repeat(64)
const comment = 'c'.repeat(64)
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Поиск', exact: true })
const results = (page: Page) => page.getByTestId('search-results')

async function setup(page: Page, path = '', width = 1440, apps = false) {
  await page.setViewportSize({ width, height: width === 320 ? 620 : 850 })
  await page.addInitScript(() => localStorage.setItem('bastyon_locale', 'ru'))
  await useMockNode(page, {
    profiles: [
      { address, name: 'Маяк', reputation: 540, badges: ['moderator'] },
      ...Array.from({ length: 22 }, (_, n) => ({
        address: 'POrbitBird' + n,
        name: 'Птица ' + (n + 1),
      })),
    ],
    posts: [
      {
        address,
        txid: id,
        caption: 'Маяк на скале',
        message: 'Вечерняя прогулка вдоль берега',
        tags: ['маяки'],
      },
      { address, txid: linked, message: 'bastyon://post?s=' + id },
    ],
    tags: ['маяки'],
    comments: [{ address, id: comment, postid: id, message: 'Вид с моря' }],
    apps: apps
      ? [{ id: 'atlas', scope: 'atlas.invalid', name: 'Маяк - атлас', ad: { r: 10 } }]
      : [],
  })
  const calls: unknown[][] = []
  page.on('request', (req) => {
    if (req.method() === 'POST' && /\/(search|searchusers|gethierarchicalstrip)$/.test(req.url()))
      calls.push(req.postDataJSON().parameters)
  })
  await page.goto(entry + path)
  await expect(page.locator('main h1')).toBeVisible({ timeout: 30000 })
  return calls
}
async function open(page: Page, text?: string) {
  await page.keyboard.press('/')
  const input = dialog(page).getByRole('searchbox')
  await expect(input).toBeFocused()
  if (text !== undefined) await input.fill(text)
  return input
}
async function paste(page: Page, value: string) {
  await dialog(page)
    .getByRole('searchbox')
    .evaluate((el, value) => {
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clipboardData', { value: { getData: () => value } })
      el.dispatchEvent(event)
      if (!event.defaultPrevented) throw Error('Не обработана вставка')
    }, value)
}
for (const width of [320, 820, 1440]) {
  test('Подсказки, клавиатура, все результаты и теги при ширине ' + width, async ({ page }) => {
    await setup(page, '', width, true)
    const box = dialog(page)
    const input = await open(page, 'маяк')
    const account = box.getByRole('button', { name: /Маяк Репутация|Маяк.*540/ })
    await expect(account).toBeVisible()
    await expect(box.getByText('Маяк на скале')).toBeVisible()
    await expect(box.getByText('#маяки')).toBeVisible()
    await expect(box.getByText('Маяк - атлас')).toBeVisible()
    await expect(box.getByText('Вечерняя прогулка вдоль берега')).toBeVisible()
    expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await input.press('ArrowDown')
    await expect(box.getByRole('button', { name: /Маяк - атлас/ })).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(input).toBeFocused()
    await box.getByRole('button', { name: /^Все/ }).first().click()
    await expect(box).toHaveCount(0)
    const list = results(page)
    await expect(list.getByText('Маяк', { exact: true })).toBeVisible()
    await list.getByRole('button', { name: 'Посты', exact: true }).click()
    await expect(list.locator('.post-card')).toHaveCount(1)
    await expect(list).toContainText('Вечерняя прогулка')
    await list.getByRole('button', { name: 'Теги', exact: true }).click()
    await list.getByText('#маяки').click()
    await expect(list).toContainText('Лента по тегам: #маяки')
    await expect(list.locator('nav')).toHaveCount(0)
    await expect(list.locator('.post-card').first()).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    ).toBeLessThanOrEqual(1)
    await list.locator('button.edit').click()
    await expect(input).toHaveValue('#маяки')
    await box.getByRole('button', { name: 'Очистить', exact: true }).click()
    await expect(input).toBeFocused()
    await expect(box.getByText('Недавнее')).toBeVisible()
  })
}
test('Адрес профиля, локальная история, повтор, удаление и очистка', async ({ page }) => {
  await setup(page)
  const box = dialog(page)
  await open(page, 'маяк')
  await box.getByText('Маяк', { exact: true }).click()
  await expect(page).toHaveURL(entry + address)
  await page.reload()
  await expect(page.getByTestId('profile-bio')).toBeVisible()
  const input = await open(page)
  await expect(box.getByText('Маяк', { exact: true })).toBeVisible()
  await input.fill('маяк')
  await box.getByText('#маяки').click()
  await expect(results(page)).toContainText('#маяки')
  await open(page, '')
  await expect(box.getByText('#маяки')).toBeVisible()
  await box.getByRole('button', { name: 'Убрать из истории' }).first().click()
  await expect(box.getByText('#маяки')).toHaveCount(0)
  await box.getByText('Маяк', { exact: true }).click()
  await expect(page).toHaveURL(entry + address)
  await open(page)
  await box.getByRole('button', { name: 'Очистить' }).click()
  await expect(box.getByText('Недавнее')).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId('profile-bio')).toBeVisible()
  await open(page)
  await expect(box.getByText('Маяк')).toHaveCount(0)
})
test('Прямая ссылка на комментарий, переход из подсказки и поиск по нику', async ({ page }) => {
  await setup(page)
  await open(page)
  await paste(page, 'https://bastyon.com/post?s=' + id + '&commentid=' + comment)
  await expect(page).toHaveURL(entry + 'post/' + id + '?commentid=' + comment)
  await expect(page.locator('main')).toContainText('Маяк на скале')
  await open(page, 'bastyon')
  const row = dialog(page).getByRole('button', { name: /Ссылка на пост/ })
  await expect(row).toContainText('Маяк на скале')
  await row.click()
  await expect(page).toHaveURL(entry + 'post/' + linked)
  await expect(dialog(page)).toHaveCount(0)
  const input = await open(page, '@Маяк')
  await input.press('Enter')
  await expect(page).toHaveURL(entry + address)
})
test('Поиск по тегам без полнотекстового запроса, пустая выдача и возврат', async ({ page }) => {
  const calls = await setup(page, 'search?q=%23sun+%23sea')
  const list = results(page)
  await expect(list).toContainText('Лента по тегам: #sun #sea')
  await expect(list.locator('.post-card').first()).toBeVisible()
  expect(calls.some((params) => params[0] === '#sun #sea')).toBe(false)
  expect(calls.some((params) => JSON.stringify(params[4]) === '["sun","sea"]')).toBe(true)
  const input = await open(page, 'нетсовпадений')
  await input.press('Enter')
  await expect(list).toContainText('ничего не найдено')
  await page.goBack()
  await expect(list).toContainText('Лента по тегам')
})
test('Пагинация с фиксацией блока, повтор после ошибки и сброс при смене типа', async ({
  page,
}) => {
  await page.route(/\/services\/search-service.ts(\?.*)?$/, async (route) => {
    const resource = await route.fetch()
    const text = await resource.text()
    await route.fulfill({
      response: resource,
      body: text.replace(
        /async function searchUsers\([^)]*\)\s*\{/,
        (s) =>
          s + 'if (arguments[1]?.count===40 && !sessionStorage.getItem("ok")) throw Error("test")'
      ),
    })
  })
  const calls = await setup(page, 'search?q=Птица')
  const list = results(page)
  await expect(list.locator('[data-result]')).toHaveCount(20)
  await list.getByRole('button', { name: 'Показать ещё' }).click()
  await expect(list.getByRole('alert')).toBeVisible({ timeout: 15000 })
  await expect(list.locator('[data-result]')).toHaveCount(20)
  await page.evaluate(() => sessionStorage.setItem('ok', '1'))
  await list.getByRole('alert').getByRole('button').click()
  await expect(list.locator('[data-result]')).toHaveCount(22)
  expect(calls).toContainEqual(['Птица', 'users', HEIGHT, 0, 40])
  await list.getByRole('button', { name: 'Посты', exact: true }).click()
  await expect(list).toContainText('ничего не найдено')
  expect(calls).toContainEqual(['Птица', 'posts', 0, 0, 20])
})
test('Хеш дает два пути в обозреватель', async ({ page }) => {
  await setup(page)
  await open(page, id)
  await expect(dialog(page).getByText('Открыть блок')).toBeVisible()
  await dialog(page).getByText('Открыть транзакцию').click()
  await expect(page).toHaveURL('/src/designs/orbit/feed.html#/explorer/tx/' + id)
})
test('IPFS - публичный файл, приватное подтверждение, отмена, запрет через Tor', async ({
  page,
}) => {
  const cid = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi'
  await page.route(/\/ipfs-node-loader.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
 export function stopIpfsNode(){}
 import { TransportError } from '/src/helpers/ipfs/ipfs-errors.ts'
 let first = true
 export async function loadIpfsNode(){return {openIpfs:async()=>{
   if (first) { first = false; throw new TransportError('timeout', 'test') }
   return {entity:{kind:'file',size:5,chunks:(async function*(){yield new TextEncoder().encode('hello')})()}}
 }}}`,
    })
  )
  const calls = await setup(page)
  await open(page)
  await paste(page, 'ipfs://' + cid + '/readme.txt')
  const viewer = page.getByRole('dialog')
  await expect(viewer.getByRole('alert')).toContainText('Не удалось получить данные из IPFS')
  await page.setViewportSize({ width: 355, height: 533 })
  const retry = viewer.getByRole('button', { name: 'Повторить', exact: true })
  await expect(retry).toBeInViewport({ ratio: 1 })
  await retry.click()
  await page.setViewportSize({ width: 1440, height: 850 })
  await expect(page.getByRole('dialog').locator('pre')).toHaveText('hello')
  await page.keyboard.press('Escape')
  await open(page)
  await paste(page, 'ipfs://' + cid + '/file#key=' + 'A'.repeat(44) + '&name=report.pdf&size=123')
  await expect(page.getByRole('dialog')).toContainText('report.pdf')
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await open(page)
  await expect(dialog(page).getByText('Недавнее')).toHaveCount(0)
  await patchStore(page, 'tor', { enabled: true, available: true })
  await paste(page, cid)
  await expect(page.getByRole('dialog')).toContainText('Включён Tor')
  expect(JSON.stringify(calls)).not.toContain(cid)
})

test('Сервис из подсказки восстанавливается в клиенте по истории', async ({ page }) => {
  await setup(page, '', 1440, true)
  await page.route('https://atlas.invalid/**', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      headers: { 'Cross-Origin-Embedder-Policy': 'credentialless' },
      body: '<!doctype html><meta charset="utf-8"><main>Карта бухты</main>',
    })
  )
  await open(page, 'маяк')
  await dialog(page).getByText('Маяк - атлас').click()
  await expect(page).toHaveURL(/\/app\/atlas/)
  const frame = page.frameLocator('iframe[src^="https://atlas.invalid"]').getByText('Карта бухты')
  await frame.evaluate(() => parent.postMessage({ event: 'loaded' }, '*'), {}, { timeout: 15000 })
  await expect(frame).toBeVisible()
})

test('Запоздалый ответ на поиск по нику не открывает профиль поверх другого запроса', async ({
  page,
}) => {
  await setup(page)
  let release!: () => void
  const waiting = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(/\/searchusers$/, async (route) => {
    if (
      route.request().method() === 'POST' &&
      route.request().postDataJSON().parameters[0] === 'птица 21'
    )
      await waiting
    await route.fallback()
  })
  const input = await open(page, '@птица 21')
  const request = page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().endsWith('/searchusers')
  )
  await input.press('Enter')
  await request
  await input.fill('Птица')
  await input.press('Enter')
  const list = results(page)
  await expect(list.locator('[data-result]')).toHaveCount(20)
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/searchusers') && r.request().method() === 'POST'
  )
  release()
  await response
  await list.getByRole('button', { name: 'Теги', exact: true }).click()
  await expect(list).toContainText('ничего не найдено')
  await expect(page).toHaveURL(/type=tags/)
})

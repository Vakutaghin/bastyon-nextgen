import { test, expect, type Page } from '@playwright/test'
import { designs, prepareDesign, signInTestUser } from './support/designs'

const choice = (page: Page) => page.evaluate(() => localStorage.getItem('bastyon_design'))
const button = (page: Page, name: string) =>
  page.getByRole('button', { name: 'Перейти на дизайн ' + name })

async function checkHeader(page: Page, name: string) {
  await expect(button(page, name)).toBeVisible({ timeout: 30000 })
  for (const width of [320, 390, 820, 1024, 1440]) {
    await page.setViewportSize({ width, height: 880 })
    await expect(button(page, name)).toBeInViewport({ ratio: 1 })
    await expect
      .poll(
        () =>
          button(page, name).evaluate((el) => {
            const bar = el.closest('[data-screen-edge="top"]')!
            return bar.scrollWidth - bar.clientWidth
          }),
        { message: name + ' at ' + width }
      )
      .toBeLessThanOrEqual(1)
  }
}

test('Шапка Classic и Orbit меняет дизайн только после подтверждения на той же странице', async ({
  page,
}) => {
  test.setTimeout(90000)
  const client = await prepareDesign(page, 'Classic', { profiles: [], posts: [] })
  await client.visit('/top?from=header#results')
  const url = page.url()
  await checkHeader(page, 'Orbit')
  for (const [target, previous] of [
    ['Orbit', 'classic'],
    ['Classic', 'orbit'],
  ] as const) {
    const toggle = button(page, target)
    const dialog = page.getByRole('dialog', { name: 'Перейти на дизайн ' + target })
    await page.setViewportSize({ width: 390, height: 800 })
    await toggle.click()
    await expect(dialog).toBeVisible()
    await expect.poll(() => choice(page)).toBe(previous)
    await dialog.getByRole('button', { name: 'Отмена' }).click()
    await expect(dialog).toBeHidden()
    await expect.poll(() => choice(page)).toBe(previous)
    await toggle.click()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect.poll(() => choice(page)).toBe(previous)
    await toggle.click()
    await dialog.getByRole('button', { name: 'Переключить' }).click()
    await checkHeader(page, target === 'Orbit' ? 'Classic' : 'Orbit')
    expect(await choice(page)).toBe(target.toLowerCase())
    expect(page.url()).toBe(url)
    await client.fits()
  }
})

test('Операция во время подтверждения блокирует смену дизайна', async ({ page }) => {
  test.setTimeout(60000)
  const client = await prepareDesign(page, 'Classic', { profiles: [], posts: [] })
  await client.visit('/top')
  const toggle = button(page, 'Orbit')
  await toggle.click()
  const confirm = page.getByRole('button', { name: 'Переключить' })
  await expect(confirm).toBeVisible()
  await page.evaluate(async () => {
    const { usePendingTransactionsStore } =
      await import('/src/stores/pending-transactions-store.ts')
    usePendingTransactionsStore().$patch({
      items: [{ kind: 'transfer', txid: 'a'.repeat(64), createdAt: Date.now() }],
    })
  })
  await confirm.click()
  await expect(confirm).toBeHidden()
  await expect(page.getByText(/Операций без подтверждения сети - 1/).first()).toBeVisible()
  await expect(toggle).toBeVisible()
  expect(await choice(page)).toBe('classic')
  await toggle.click()
  await expect(confirm).toBeHidden()
  await client.fits()
})

for (const design of designs) {
  test(
    design + ' - на ленте две операции ждут блока, после подтверждения дизайн доступен',
    async ({ page }) => {
      test.setTimeout(60000)
      const app = await prepareDesign(page, design, { profiles: [], posts: [] }, 'ru', true)
      const checked = new Set<string>()
      let confirmed = false
      await page.route(/\.pocketnet\.app:8899\/rpc(-ex)?\/getrawtransaction$/, async (route) => {
        const headers = {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        }
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
        const [txid] = route.request().postDataJSON().parameters
        checked.add(txid)
        await route.fulfill({
          headers,
          json: { result: 'success', data: { txid, confirmations: confirmed ? 1 : 0 } },
        })
      })
      await app.visit('/')
      const toggle = button(page, design === 'Classic' ? 'Orbit' : 'Classic')
      await expect(toggle).toBeVisible({ timeout: 25000 })
      await signInTestUser(page)
      await page.evaluate(async () => {
        const { usePendingTransactionsStore } =
          await import('/src/stores/pending-transactions-store.ts')
        usePendingTransactionsStore().$patch({
          items: ['a', 'b'].map((id) => ({
            kind: 'subscribe' as const,
            txid: id.repeat(64),
            createdAt: Date.now(),
          })),
        })
      })
      const clock = page.getByRole('button', { name: /Ожидают подтверждения/ }).first()
      await expect(clock).toBeVisible()
      const confirm = page.getByRole('button', { name: 'Переключить', exact: true })
      await toggle.click()
      // Проверяем видимое предупреждение, исключая его копию для экранного диктора.
      const warning = page
        .locator('[data-type="warning"], [data-kind="warning"]')
        .filter({ hasText: /Операций без подтверждения сети - 2.*песочные часы/ })
      await expect(warning).toBeVisible()
      await expect(confirm).toBeHidden()
      await expect.poll(() => checked.size).toBe(2)
      confirmed = true
      await toggle.click()
      await expect(clock).toBeHidden()
      await toggle.click()
      await expect(confirm).toBeVisible()
      await expect(warning).toBeHidden()
      await app.fits()
    }
  )
}

test('Ошибка сохранения не перезагружает страницу', async ({ page }) => {
  test.setTimeout(60000)
  const client = await prepareDesign(page, 'Classic', { profiles: [], posts: [] })
  await client.visit('/top')
  await page.evaluate(() => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'bastyon_design') throw new Error('Storage unavailable')
      write.call(this, key, value)
    }
  })
  await button(page, 'Orbit').click()
  await page.getByRole('button', { name: 'Переключить' }).click()
  await expect(
    page.getByText('Не удалось сохранить выбор дизайна.', { exact: true }).first()
  ).toBeVisible()
  expect(await choice(page)).toBe('classic')
  await client.fits()
})

test('Неизвестный дизайн и отказ чтения оставляют Classic, запись без результата не обновляет страницу', async ({
  page,
}) => {
  test.setTimeout(90000)
  const client = await prepareDesign(page, 'Classic', { profiles: [], posts: [] })
  await page.addInitScript(() => {
    localStorage.setItem('bastyon_design', 'obsolete')
  })
  await client.visit('/top')
  await expect(button(page, 'Orbit')).toBeVisible({ timeout: 25000 })
  await page.addInitScript(() => {
    const read = Storage.prototype.getItem
    Storage.prototype.getItem = function (key) {
      if (key === 'bastyon_design') throw new Error('Storage unavailable')
      return read.call(this, key)
    }
  })
  await page.reload()
  await expect(button(page, 'Orbit')).toBeVisible({ timeout: 25000 })
  await button(page, 'Orbit').click()
  await page.evaluate(() => {
    document.body.dataset.beforeSwitch = 'yes'
  })
  await page.getByRole('button', { name: 'Переключить' }).click()
  await expect(
    page.getByText('Не удалось сохранить выбор дизайна.', { exact: true }).first()
  ).toBeVisible()
  await expect(page.locator('body')).toHaveAttribute('data-before-switch', 'yes')
  await expect(button(page, 'Orbit')).toBeVisible()
  await client.fits()
})

import { expect, test } from '@playwright/test'
import { designs, prepareDesign } from './support/designs'
import type { MockNodeData } from './support/mock-node'

const address = 'PDesignAuthor'.padEnd(34, 'x')
const txid = 'a'.repeat(64)
const message = 'Ночные созвездия над обсерваторией'
const about = 'Заметки об астрономии'
const data: MockNodeData = {
  profiles: [
    { address, name: 'SkyLab', about, reputation: 710 },
    { address: 'PDesignGuest'.padEnd(34, 'x'), name: 'SeaLab', reputation: 150 },
  ],
  posts: [
    { address, txid, message, comments: 1, language: 'ru' },
    {
      address,
      txid: 'b'.repeat(64),
      message: 'Секретная запись',
      settings: { f: '1' },
      byIdOnly: true,
    },
    { address, txid: 'c'.repeat(64), message: 'Старый текст', deleted: true, byIdOnly: true },
  ],
  comments: [{ address, postid: txid, id: 'root', message: 'Где искать Орион?' }],
}

for (const design of designs) {
  test.describe(design + ' - публичные страницы', () => {
    test.setTimeout(90000)
    test('Публикация в ленте, обсуждение, ограничения и встроенный режим', async ({ page }) => {
      const { visit, fits } = await prepareDesign(page, design, data)
      await visit('/')
      await expect(page.getByText(message).first()).toBeVisible({ timeout: 20000 })
      await visit('/post/' + txid + '?commentid=root')
      await expect(page.getByText('Где искать Орион?').first()).toBeVisible({ timeout: 15000 })
      await visit('/embed/post/' + txid)
      await expect(page.getByText(message).first()).toBeVisible({ timeout: 15000 })
      await expect(page.locator('aside nav, [data-help-link]')).toHaveCount(0)
      await page.keyboard.press('F1')
      await expect(page.getByRole('button', { name: 'Открыть в справке' })).toHaveCount(0)
      await visit('/embed/post/' + 'b'.repeat(64))
      await expect(page.getByText(/подписчик/i).first()).toBeVisible({ timeout: 15000 })
      await expect(page.getByText('Секретная запись')).toHaveCount(0)
      await visit('/post/' + 'c'.repeat(64))
      await expect(page.getByText(/Публикация удалена|Пост удал[её]н/).first()).toBeVisible({
        timeout: 15000,
      })
      await expect(page.getByText('Старый текст')).toHaveCount(0)
      await fits()
    })
    test('Поиск по тексту, сортировка и фильтр топа, профиль с публикацией', async ({ page }) => {
      const { visit, fits } = await prepareDesign(page, design, data)
      await page.route('**/getusersubscribers', async (route) => {
        const request = route.request()
        if (request.method() !== 'POST' || request.postDataJSON().parameters[1] !== 'reputation')
          return route.fallback()
        await route.fulfill({
          headers: { 'Access-Control-Allow-Origin': '*' },
          json: {
            result: 'success',
            data: data.profiles
              .map((p) => ({ address: p.address, reputation: p.reputation! * 10 }))
              .reverse(),
          },
        })
      })
      await visit('/search?q=созвездия')
      await page.getByRole('button', { name: 'Посты', exact: true }).click()
      await expect(page).toHaveURL(/type=posts/)
      await expect(page.getByText(message).first()).toBeVisible({ timeout: 20000 })
      await visit('/top')
      const rows = page.getByTestId('top-accounts').getByRole('listitem')
      await expect(rows.first()).toContainText('SkyLab', { timeout: 15000 })
      await expect(rows).toHaveCount(2)
      await page.getByRole('textbox', { name: 'Найти в топе по имени или адресу' }).fill('@sky')
      await expect(rows).toHaveCount(1)
      await rows.getByText('SkyLab', { exact: true }).click()
      await expect(page).toHaveURL(/\/skylab$/)
      await expect(page.getByText(about).first()).toBeVisible({ timeout: 15000 })
      await expect(page.getByText(message).first()).toBeVisible()
      await fits()
    })
  })
}

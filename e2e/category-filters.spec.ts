import { test, expect } from '@playwright/test'
import { useMockNode } from './support/mock-node'

for (const width of [1400, 390]) {
  test('Свои категории, исключения и отдельные теги на ширине ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await useMockNode(page, { profiles: [], posts: [], comments: [] })
    await page.goto('/')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('Понятно')
      .click({ timeout: 5000 })
      .catch(() => {})
    if (width < 600) await button('Меню').click()
    await button('Добавить категорию').click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox').first().fill('На прогулке')
    await dialog.getByRole('textbox').last().fill('#Лес, парки лес')
    await expect(dialog.getByText('#лес #парки')).toBeVisible()
    await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
    await expect(button('На прогулке')).toHaveAttribute('aria-pressed', 'true')
    await button('Исключить из ленты На прогулке').click()
    await expect(button('На прогулке')).toHaveAttribute('aria-pressed', 'false')
    await button('Изменить категорию На прогулке').click()
    await dialog.getByRole('textbox').first().fill('Природа рядом')
    await dialog.getByRole('textbox').last().fill('парк, озеро')
    await dialog.getByRole('button', { name: 'Сохранить' }).click()
    await expect(button('Снять исключение Природа рядом')).toHaveAttribute('aria-pressed', 'true')
    await button('Добавить теги').click()
    await dialog.getByRole('textbox').fill('необычный_тег')
    await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
    await expect(button('#необычный_тег')).toBeVisible()
    await button('Все теги').click()
    await expect(button('Все теги')).toHaveAttribute('aria-pressed', 'true')
    await page.reload()
    if (width < 600) await button('Меню').click()
    await expect(button('Снять исключение Природа рядом')).toBeVisible()
    await expect(button('Все теги')).toHaveAttribute('aria-pressed', 'true')
    await button('Любой тег').click()
    await button('Природа рядом').click()
    await expect(button('Исключить из ленты Природа рядом')).toBeVisible()
    await button('#необычный_тег').click()
    await expect(button('#необычный_тег')).toHaveCount(0)
    await button('Удалить Природа рядом').click()
    await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
    await expect(button('Природа рядом')).toHaveCount(0)
  })
}

test('карточка сворачивает только полный набор тегов, исключение убирает и частичное совпадение', async ({
  page,
}) => {
  const author = { address: 'PAmockCategory1111111111111111111', name: 'example_reader' }
  await useMockNode(page, {
    profiles: [author],
    posts: [
      {
        txid: 'd'.repeat(64),
        address: author.address,
        message: 'Новая разработка',
        tags: ['наука', 'технологии'],
      },
      { txid: 'e'.repeat(64), address: author.address, message: 'Наблюдение', tags: ['наука'] },
      {
        txid: 'f'.repeat(64),
        address: author.address,
        message: 'Рассказ о цветах',
        tags: ['цветы'],
      },
    ],
  })
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto('/')
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5000 })
    .catch(() => {})
  await expect(page.getByText('#наука', { exact: true })).toHaveCount(1)
  await expect(page.getByText('#технологии', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Исключить из ленты Наука/Технологии' }).click()
  await expect(page.getByText('Рассказ о цветах', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Наблюдение', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Новая разработка', { exact: true })).toHaveCount(0)
})

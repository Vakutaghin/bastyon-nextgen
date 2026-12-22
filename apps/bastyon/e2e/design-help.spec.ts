import { expect, test } from '@playwright/test'
import { designs, prepareDesign } from './support/designs'

const empty = { profiles: [], posts: [], comments: [] }
for (const design of designs) {
  test.describe(design + ' - справка', () => {
    test.setTimeout(90000)
    test('Старый адрес, поиск, подсветка, избранное, указатель и возврат', async ({ page }) => {
      const { visit, fits } = await prepareDesign(page, design, empty)
      await visit('/info/faq')
      const article = page.locator('article')
      await expect(
        article.getByRole('heading', { name: 'Частые вопросы', exact: true })
      ).toBeVisible({ timeout: 25000 })
      await expect(page).toHaveURL(/\/help\/faq$/)
      await expect(page).toHaveTitle(/Частые вопросы/)
      const tab = (name: string) => page.getByRole('tab', { name, exact: true })
      const pane = page.getByRole('tabpanel')
      await tab('Поиск').click()
      const field = pane.getByPlaceholder('Что найти?')
      await field.fill('блокчейн')
      await expect(pane.locator('mark').first()).toBeVisible()
      await field.press('Enter')
      await expect(page).toHaveURL(/\?hl=/)
      await expect(article.locator('mark').first()).toBeVisible()
      await page.getByRole('button', { name: 'Убрать подсветку' }).click()
      await expect(article.locator('mark')).toHaveCount(0)
      await page.getByRole('button', { name: 'Добавить в избранное', exact: true }).click()
      await page.reload()
      await tab('Избранное').click({ timeout: 20000 })
      await expect(pane.getByRole('link')).toHaveCount(1)
      await pane.getByRole('button', { name: 'Убрать из избранного' }).click()
      await expect(pane.getByRole('link')).toHaveCount(0)
      await tab('Указатель').click()
      await pane.getByPlaceholder('Слово или термин').fill('Частые вопросы')
      await pane.getByRole('button').filter({ hasText: 'Частые вопросы' }).first().click()
      await expect(page).toHaveURL(/\/help\/faq$/)
      await page.getByRole('button', { name: 'Скрыть панель', exact: true }).click()
      await expect(pane).toHaveCount(0)
      await page.getByRole('button', { name: 'Показать панель', exact: true }).click()
      await expect(pane).toBeVisible()
      await fits()
    })
    test('F1, переходы внутри панели, словарь и открытие на весь экран', async ({ page }) => {
      const { visit, fits } = await prepareDesign(page, design, empty)
      await visit('/')
      await expect(page.getByRole('heading', { name: 'Лента', exact: true }).first()).toBeVisible({
        timeout: 25000,
      })
      const original = page.url()
      await page.keyboard.press('F1')
      const opening = page.getByRole('button', { name: 'Открыть в справке' })
      await expect(opening).toBeVisible({ timeout: 20000 })
      const article = page
        .locator('article')
        .filter({ has: page.getByRole('heading', { name: 'Лента', exact: true }) })
      await article.getByRole('link', { name: 'Продвижение поста' }).first().click()
      await expect(page).toHaveURL(original)
      await page
        .getByRole('button', { name: 'Назад', exact: true })
        .filter({ hasText: 'Назад' })
        .click()
      await article.getByRole('button', { name: 'нода', exact: true }).first().click()
      await page.getByRole('link', { name: 'Подробнее в словаре' }).click()
      await expect(
        page.locator('article').getByRole('heading', { name: 'Словарь', exact: true })
      ).toBeVisible()
      await opening.click()
      await expect(page).toHaveURL(/\/help\/glossary#.+/)
      await expect(
        page.locator('article').getByRole('heading', { name: 'Нода', exact: true })
      ).toBeInViewport()
      await fits()
    })
    test('Узкий экран, содержание, неизвестная статья и прямая ссылка на раздел', async ({
      page,
    }) => {
      const { visit, fits } = await prepareDesign(page, design, empty)
      await page.setViewportSize({ width: 320, height: 680 })
      await visit('/help/no-such-topic')
      await page.getByRole('button', { name: 'На главную справки' }).click({ timeout: 25000 })
      await page.getByRole('tabpanel').getByRole('link', { name: 'Лента', exact: true }).click()
      await expect(
        page.locator('article').getByRole('heading', { name: 'Лента', exact: true })
      ).toBeVisible()
      await expect(page.getByRole('tabpanel')).toHaveCount(0)
      await fits()
      await page.getByRole('button', { name: 'Содержание', exact: true }).click()
      await expect(page.getByRole('tabpanel')).toBeVisible()
      await visit('/help/settings#layout')
      await expect(page.locator('[data-help-key=layout]')).toBeInViewport({ timeout: 15000 })
      await fits()
    })
  })
}

test('Orbit - меню, английская справка, темная тема и ширина планшета', async ({ page }) => {
  test.setTimeout(90000)
  await page.addInitScript(() => localStorage.setItem('bastyon_theme', 'dark'))
  const { visit, fits } = await prepareDesign(page, 'Orbit', empty, 'en')
  await page.setViewportSize({ width: 1440, height: 900 })
  await visit('/')
  await page.locator('aside nav').getByRole('button', { name: 'Help', exact: true }).click()
  await expect(page).toHaveURL(/#\/help$/)
  const pane = page.getByRole('tabpanel')
  await pane.getByRole('link', { name: 'Feed', exact: true }).click()
  await expect(
    page.getByTestId('help-article').getByRole('heading', { name: 'Feed', exact: true })
  ).toBeVisible()
  for (const width of [1440, 1024, 820, 390]) {
    await page.setViewportSize({ width, height: 820 })
    await expect(pane).toHaveCount(width === 390 ? 0 : 1)
    await fits()
  }
})

for (const design of designs) {
  for (const locale of ['ru', 'en'] as const) {
    test(`${design} - Mesh and Tor privacy (${locale})`, async ({ page }) => {
      test.setTimeout(90000)
      const { visit } = await prepareDesign(page, design, empty, locale)
      if (locale === 'en') {
        await page.addLocatorHandler(
          page.getByRole('button', { name: 'Got it', exact: true }),
          (button) => button.click()
        )
      }
      const warning = locale === 'ru' ? 'местоположение передатчика' : 'locate the transmitter'
      const article = page.locator('article')
      await visit('/help/tor')
      await expect(article).toContainText(warning, { timeout: 25000 })
      await article.locator('a[href$="/help/mesh"]').first().click()
      await expect(article).toContainText('Meshtastic')
      await expect(article).toContainText('PKI')
      await expect(article).toContainText(warning)
      await article.locator('a[href$="/help/tor"]').last().click()
      await expect(page).toHaveURL(/\/help\/tor$/)
    })
  }
}

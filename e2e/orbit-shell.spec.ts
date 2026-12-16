import { test, expect, type Page } from '@playwright/test'

test.use({ locale: 'ru-RU', reducedMotion: 'reduce' })
const url = '/src/designs/orbit/shell.html'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const bounds = (page: Page) =>
  page.locator('main').evaluate((el) => [el.getBoundingClientRect().left, el.clientWidth])

for (const width of [320, 390, 820, 1024, 1440]) {
  test('Orbit сохраняет ширину между страницами и окнами ' + width, async ({ page }) => {
    const unexpected: string[] = []
    page.on('request', (r) => {
      const u = new URL(r.url())
      if (
        u.hostname !== 'localhost' ||
        /\/src\/(main\.ts|b-components\/|components\/|pages\/|designs\/classic\/|design-manager\/|mini-apps\/ui\/)/.test(
          u.pathname
        )
      )
        unexpected.push(u.pathname)
    })
    await page.setViewportSize({ width, height: 760 })
    await page.goto(url)
    await expect(page.getByRole('switch')).toHaveCount(20)
    const initial = await bounds(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width
    )
    const dialog = page.getByRole('dialog')
    if (width <= 1024) {
      await expect(page.locator('aside')).toHaveCount(0)
      await button(page, 'Меню').press('Enter')
      await expect(dialog).toBeFocused()
      await expect(page.locator('html')).toHaveClass(/ui-scroll-locked/)
      expect(await bounds(page)).toEqual(initial)
      await dialog.getByRole('button', { name: 'Видео', exact: true }).click()
    } else {
      await expect(page.locator('aside')).toHaveCount(2)
      await button(page, 'Видео').click()
    }
    await expect(page.locator('h1')).toHaveText('Видео')
    await expect(dialog).toHaveCount(0)
    expect(await bounds(page)).toEqual(initial)
    await button(page, 'Bastyon').click()
    await expect(page.locator('h1')).toHaveText('Лента')
    expect(await bounds(page)).toEqual(initial)
    await page.keyboard.press('/')
    await expect(page.getByRole('searchbox')).toBeFocused()
    expect(await bounds(page)).toEqual(initial)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(unexpected).toEqual([])
  })
}

test('Панели, режим ширины, история и тема независимы', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 720 })
  await page.goto(url)
  const start = await bounds(page)
  await button(page, 'Свернуть меню').click()
  expect((await bounds(page))[1]).toBeGreaterThan(start[1]!)
  await button(page, 'Скрыть боковую панель').click()
  await expect(page.locator('aside')).toHaveCount(1)
  await button(page, 'Ширина страницы').click()
  const full = await bounds(page)
  expect(full[1]).toBeGreaterThan(1300)
  await button(page, 'Тёмная').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await button(page, 'Статьи').click()
  await expect(page).toHaveURL(/#\/\?feedMode=article$/)
  await button(page, 'Назад').click()
  await expect(page.locator('h1')).toHaveText('Лента')
  await button(page, 'Вперёд').click()
  await expect(page.locator('h1')).toHaveText('Статьи')
  expect(await bounds(page)).toEqual(full)
  await button(page, 'Ширина страницы').click()
  await button(page, 'Развернуть меню').click()
  await button(page, 'Показать боковую панель').click()
  expect(await bounds(page)).toEqual(start)
  expect(await page.evaluate(() => localStorage.getItem('bastyon_page_width'))).toBeNull()
})

test('Поиск с клавиатуры, профиль, недавние запросы и смена аккаунта', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 640 })
  await page.goto(url)
  const open = button(page, 'Поиск')
  const dialog = page.getByRole('dialog')
  const input = page.getByRole('searchbox')
  await open.click()
  await expect(input).toBeFocused()
  const y = (await input.boundingBox())!.y
  await input.fill('no-match-123')
  await expect(dialog.getByText('Ничего не найдено')).toBeVisible()
  expect((await input.boundingBox())!.y).toBe(y)
  await input.fill('Atlas')
  await input.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('h1')).toHaveText('Atlas')
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await button(page, 'Наверх').click()
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
  await open.click()
  await expect(dialog.getByText('Недавнее')).toBeVisible()
  await button(page, 'Убрать из истории').click()
  await expect(dialog.getByText('Недавнее')).toHaveCount(0)
  await input.fill('#крипто')
  await input.press('Enter')
  await expect(page.locator('main').getByText('Криптовалюта', { exact: true })).toBeVisible()
  await button(page, 'Меню аккаунта').click()
  await button(page, 'Сменить аккаунт').click()
  await expect(page.locator('h1')).toHaveText('Лента')
  await open.click()
  await expect(input).toBeFocused()
  await expect(dialog.getByText('Недавнее')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await button(page, 'Меню аккаунта').click()
  await button(page, 'Выйти').click()
  await button(page, 'Меню аккаунта').click()
  await button(page, 'Войти').click()
  await expect(page.locator('header').first()).toContainText('Orbit Studio')
})

test('Планшет с сенсорным вводом, Back и переход между режимами', async ({ page }) => {
  await page.addInitScript(() => {
    const media = window.matchMedia.bind(window)
    window.matchMedia = (q) => media(q.includes('pointer: coarse') ? 'all' : q)
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(url)
  await expect(page.locator('aside')).toHaveCount(1)
  const menu = button(page, 'Меню')
  await menu.press('Enter')
  await expect(page.getByRole('dialog')).toBeFocused()
  expect(
    await page.evaluate(async () => {
      const path = '/src/composables/use-back-button.ts'
      return (await import(/* @vite-ignore */ path)).handleBack()
    })
  ).toBe(true)
  await expect(menu).toBeFocused()
  await page.setViewportSize({ width: 820, height: 1024 })
  await button(page, 'Показать боковую панель').click()
  await expect(page.getByRole('dialog')).toContainText('Кого читать')
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('html')).not.toHaveClass(/ui-scroll-locked/)
})

test('Вырезы, экранная клавиатура, поворот и кнопка наверх', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(screen, 'width', { get: () => 390 })
    Object.defineProperty(screen, 'height', { get: () => 844 })
    Object.defineProperty(screen, 'orientation', {
      get: () => ({ type: innerWidth > 800 ? 'landscape-primary' : 'portrait-primary' }),
    })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  await page.addStyleTag({
    content:
      ':root[data-design=orbit]{--safe-top:24px;--safe-left:16px;--safe-right:14px;--safe-bottom:26px;}',
  })
  const nav = page.getByRole('navigation')
  await expect(nav).toBeVisible()
  expect((await button(page, 'Меню').boundingBox())!.y).toBeGreaterThanOrEqual(24)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  const up = button(page, 'Наверх')
  await expect(up).toBeVisible()
  expect((await up.boundingBox())!.y + 44).toBeLessThan((await nav.boundingBox())!.y)
  await up.click()
  await button(page, 'Поиск').click()
  await expect(page.getByRole('searchbox')).toBeFocused()
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, 'height', { configurable: true, value: 410 })
    visualViewport!.dispatchEvent(new Event('resize'))
  })
  await expect(nav).toBeHidden()
  const box = (await page.getByRole('dialog').boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual(410)
  await page.keyboard.press('Escape')
  await expect(nav).toBeVisible()
  await page.evaluate(() => {
    Reflect.deleteProperty(visualViewport!, 'height')
  })
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(page.locator('html')).toHaveAttribute('data-shell', 'rail')
  const rail = (await nav.boundingBox())!
  expect(rail.width).toBeLessThan(100)
  expect((await bounds(page))[0]).toBeGreaterThanOrEqual(rail.width)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('html')).toHaveAttribute('data-shell', 'compact')
})

test('Нижняя панель не перекрывает последний язык в настройках', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(url)
  await button(page, 'Настройки').click()
  const trigger = page.locator('main [aria-haspopup="menu"]')
  await trigger.click()
  const menu = page.getByRole('menu')
  await expect(menu).toHaveAttribute('data-placement', /^(top|bottom)/)
  await expect(menu).toBeInViewport({ ratio: 1 })
  const bounds = (await menu.boundingBox())!
  const anchor = (await trigger.boundingBox())!
  expect(bounds.y + bounds.height <= anchor.y || bounds.y >= anchor.y + anchor.height).toBe(true)
  await page.getByRole('menuitemradio').last().click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh')
  await expect(page.locator('html')).toHaveAttribute('data-shell', 'compact')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('Orbit подсвечивает фокус без контура и сохраняет контрастный режим', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  const menu = button(page, 'Меню')
  await menu.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeFocused()
  await expect(dialog).toHaveCSS('outline-style', 'none')
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await expect(menu).toHaveCSS('outline-style', 'none')
  await expect(menu).not.toHaveCSS('box-shadow', 'none')
  await page.keyboard.press('/')
  const search = page.getByRole('searchbox')
  await expect(search).toBeFocused()
  await expect(search).toHaveCSS('outline-style', 'none')
  await expect(search.locator('..')).toHaveCSS('box-shadow', 'none')
  await page.emulateMedia({ contrast: 'more' })
  await expect(search).toHaveCSS('outline-style', 'solid')
})

test('На узком экране активный раздел выделен и подписи с бейджем помещаются', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(url)
  const nav = page.locator('nav[data-screen-edge="bottom"]')
  const active = nav.locator('[aria-current="page"]')
  await expect(active).toHaveText('Главная')
  await expect(nav.getByRole('button')).toHaveCount(5)
  await expect(nav.locator('b')).toHaveText('3')
  await expect(active).not.toHaveCSS('background-image', 'none')
  const box = (await nav.boundingBox())!
  expect(box.x).toBeGreaterThan(0)
  expect(box.y + box.height).toBeLessThan(640)
  for (const item of await nav.getByRole('button').all()) {
    const target = (await item.boundingBox())!
    expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44)
    expect(await item.locator('span').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  }
  await button(page, 'Сервисы').click()
  await expect(active).toHaveText('Сервисы')
})

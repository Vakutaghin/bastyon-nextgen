import { test, expect } from '@playwright/test'

test.use({ locale: 'ru-RU' })

for (const width of [320, 390, 820, 1024, 1440]) {
  test('Витрина Orbit без Classic, ширина ' + width, async ({ page }) => {
    const requests: string[] = []
    page.on('request', (request) => requests.push(request.url()))
    await page.setViewportSize({ width, height: 850 })
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
    await page.goto('/src/designs/orbit/preview.html')
    const root = page.locator('html')
    await expect(page.getByRole('status')).toHaveAccessibleName('Загрузка')
    await expect(root).toHaveAttribute('data-theme', 'dark')
    await expect(page.getByRole('status').locator('i').first()).toHaveCSS('animation-name', 'none')
    await expect(page.locator('main i').last()).toHaveCSS('animation-name', 'none')
    await page.getByRole('button', { name: 'Светлая' }).click()
    await expect(root).toHaveAttribute('data-theme', 'light')
    const switches = page.getByRole('switch')
    await expect(switches).toHaveCount(20)
    await switches.first().check()
    await expect(switches.first()).toBeChecked()
    await expect(switches.nth(1)).not.toBeChecked()
    await expect(page.locator('label svg')).toHaveCount(20)
    expect(await root.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(width)
    expect(
      requests.filter((url) =>
        /\/src\/(designs\/classic\/|main\.ts|design-manager\/|style\.css|pages\/|b-components\/|components\/|mini-apps\/ui\/)/.test(
          url
        )
      )
    ).toEqual([])
  })
}

test('Orbit сохраняет выбор при поиске и проверяет название и теги локально', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/src/designs/orbit/preview.html')
  const add = page.getByRole('button', { name: 'Добавить категорию' })
  const dialog = page.getByRole('dialog')
  const submit = dialog.getByRole('button', { name: 'Добавить', exact: true })
  const search = page.getByRole('searchbox')
  await add.click()
  await expect(submit).toBeDisabled()
  await dialog.getByLabel('Название категории').fill('  На прогулке  ')
  await dialog.getByLabel('Теги из категории').fill('#Лес, Парк лес')
  await expect(dialog.getByText('#лес #парк')).toBeVisible()
  await submit.click()
  const item = page.getByRole('switch', { name: 'На прогулке' })
  await expect(item).toBeChecked()
  await search.fill('#лес')
  await expect(item).toBeVisible()
  await search.fill('z'.repeat(120))
  await expect(page.getByText('Нет данных')).toBeVisible()
  await search.fill('')
  await expect(item).toBeChecked()
  await add.click()
  await dialog.getByLabel('Название категории').fill('на ПРОГУЛКЕ ')
  await dialog.getByLabel('Теги из категории').fill('озеро')
  await expect(dialog.getByRole('alert')).toHaveText('Категория с таким названием уже есть')
  await expect(dialog.getByLabel('Название категории')).toHaveAttribute('aria-invalid', 'true')
  await expect(submit).toBeDisabled()
  await page.mouse.click(3, 3)
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Сбросить фильтр' }).click()
  await expect(item).not.toBeChecked()
  await page.reload()
  await expect(page.getByRole('switch')).toHaveCount(20)
})

test('Orbit управляет меню, подсказкой и языком с клавиатуры', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 580 })
  await page.goto('/src/designs/orbit/preview.html')
  const menu = page.getByRole('button', { name: 'Язык' })
  const items = page.getByRole('menuitemradio')
  await menu.click()
  await expect(items.first()).toBeFocused()
  // Слева от панели виден переключатель. Первый клик только закрывает меню.
  const first = page.getByRole('switch').first()
  await first.click()
  await expect(items).toHaveCount(0)
  await expect(first).not.toBeChecked()
  await menu.press('ArrowUp')
  await expect(items.last()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(items.first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await expect(items).toHaveCount(0)
  const reset = page.getByRole('button', { name: 'Сбросить фильтр' })
  await reset.focus()
  await expect(page.getByRole('tooltip')).toHaveText('Сбросить фильтр')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await menu.press('Enter')
  await expect(items.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await expect(menu).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('bastyon_locale'))).toBeNull()
  await page.locator('main button[data-variant="primary"]').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox').last().fill('langeswort '.repeat(50))
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('Orbit удерживает фокус и закрывает окно через Escape или обработчик Android Back', async ({
  page,
}) => {
  await page.goto('/src/designs/orbit/preview.html')
  const add = page.getByRole('button', { name: 'Добавить категорию' })
  const dialog = page.getByRole('dialog')
  const back = () =>
    page.evaluate(async () => {
      const path = '/src/composables/use-back-button.ts'
      const { handleBack } = await import(/* @vite-ignore */ path)
      return handleBack()
    })
  await add.press('Enter')
  await expect(dialog).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.getByRole('button', { name: 'Отмена' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Закрыть' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(add).toBeFocused()
  await add.press('Enter')
  await expect(dialog).toBeFocused()
  expect(await back()).toBe(true)
  await expect(add).toBeFocused()
  await expect(page.locator('html')).not.toHaveClass(/ui-scroll-locked/)
  expect(await back()).toBe(false)
})

test('Замок перекрывает портал Orbit и отключает диалог до разблокировки', async ({ page }) => {
  await page.goto('/src/designs/orbit/preview.html')
  await page.getByRole('button', { name: 'Добавить категорию' }).press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeFocused()
  const unlock = await page.evaluateHandle(async () => {
    const locks = '/src/services/layers/lock-background.ts'
    const tokens = '/src/styles/design-tokens.ts'
    const { lockBackground } = await import(/* @vite-ignore */ locks)
    const { Z_INDEX } = await import(/* @vite-ignore */ tokens)
    const lock = document.createElement('button')
    lock.id = 'test-lock'
    lock.style.cssText = 'position:fixed;inset:0;z-index:' + Z_INDEX.APP_LOCK
    document.body.appendChild(lock)
    const release = lockBackground(lock)
    lock.focus()
    return () => {
      release()
      lock.remove()
    }
  })
  expect(
    await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.id)
  ).toBe('test-lock')
  await expect(page.locator('#ui-layers')).toHaveAttribute('inert', '')
  await page.keyboard.press('Escape')
  await unlock.evaluate((release) => release())
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('Orbit учитывает повышенный контраст обеих тем', async ({ page }) => {
  await page.emulateMedia({ contrast: 'more', colorScheme: 'light' })
  await page.goto('/src/designs/orbit/preview.html')
  const light = page.getByRole('button', { name: 'Светлая' })
  await expect(light).toBeVisible()
  for (const theme of ['Светлая', 'Тёмная']) {
    await page.getByRole('button', { name: theme }).click()
    const border = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--ui-border').trim()
    )
    const text = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--ui-text').trim()
    )
    expect(border).toBe(text)
  }
})

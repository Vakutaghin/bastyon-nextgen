import { test, expect, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { useMockPeerTube, VIDEO_URL, type MockPeerTubeOptions } from './support/mock-peertube'
import { patchStore } from './support/orbit-store'
import { skipFileWithoutWebKitMedia } from './support/webkit-media'

skipFileWithoutWebKitMedia()
const address = 'POrbitScreen111111111111111111111'
const txid = 'c'.repeat(64)
const entry = '/src/designs/orbit/feed.html#'
const message = '0:00 Начало\n0:10 Перевал\n0:20 Дорога домой'
const player = (page: Page) => page.getByTestId('orbit-player')
const state = (page: Page) =>
  player(page)
    .locator('video')
    .evaluate((v: HTMLVideoElement) => ({
      time: v.currentTime,
      paused: v.paused,
      rate: v.playbackRate,
      src: v.currentSrc,
    }))

async function open(page: Page, options: MockPeerTubeOptions = {}, path = '/') {
  await page.addInitScript(() => {
    localStorage.setItem('bastyon_locale', 'ru')
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.muted = true
      return play.call(this)
    }
  })
  await useMockNode(page, {
    profiles: [{ address, name: 'Студия маршрутов' }],
    posts: [
      {
        address,
        txid,
        message,
        caption: 'Горный маршрут',
        type: options.audioOnly ? 'audio' : 'video',
        url: VIDEO_URL,
      },
    ],
    comments: [],
  })
  const server = await useMockPeerTube(page, options)
  await page.goto(entry + path)
  await expect(player(page)).toBeVisible({ timeout: 20000 })
  return server
}

async function start(page: Page) {
  await player(page).getByRole('button', { name: 'Смотреть', exact: true }).click()
  await expect.poll(async () => (await state(page)).time, { timeout: 20000 }).toBeGreaterThan(0.2)
}
test('Глава в описании запускает ролик с тайм-кода, настройки и статистика работают в посте', async ({
  page,
}) => {
  await open(page, {}, '/post/' + txid)
  const box = player(page)
  await page.getByRole('button', { name: '0:10', exact: true }).click()
  await expect.poll(async () => (await state(page)).time).toBeGreaterThan(10)
  await box.hover()
  await box.getByRole('button', { name: /Пауза/ }).click()
  await expect.poll(async () => (await state(page)).paused).toBe(true)
  const slider = box.getByRole('slider', { name: 'Перемотка' })
  await expect(slider).toHaveAttribute('aria-valuemax', '30')
  const bounds = (await slider.boundingBox())!
  await page.mouse.click(bounds.x + bounds.width * 0.75, bounds.y + bounds.height / 2)
  await expect.poll(async () => (await state(page)).time).toBeCloseTo(22.5, 0)
  await expect(slider).toContainText('Дорога домой')
  await expect
    .poll(() => slider.locator('.played').evaluate((el) => el.getBoundingClientRect().width))
    .toBeCloseTo(bounds.width * 0.75, -1)
  await box.getByRole('button', { name: 'Настройки', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Статистика воспроизведения' }).click()
  const menu = page.getByTestId('player-settings')
  await expect(menu.locator('dd').first()).toHaveText('С сервера')
  await expect(menu.locator('dd').nth(1)).toHaveText('Нет данных')
  await menu.getByRole('menuitem').click()
  await menu.getByRole('menuitem', { name: /Скорость/ }).click()
  await menu.getByRole('menuitemradio', { name: '1,5', exact: true }).click()
  await expect.poll(async () => (await state(page)).rate).toBe(1.5)
  await box.focus()
  await page.keyboard.press('k')
  await expect.poll(async () => (await state(page)).paused).toBe(false)
})
test('Источник скрыт по умолчанию, выбор сохраняется и бейдж открывает статистику', async ({
  page,
}) => {
  await open(page)
  const box = player(page)
  const badge = box.getByRole('button', { name: /Статистика воспроизведения - С сервера/ })
  const menu = page.getByTestId('player-settings')
  const toggle = menu.getByRole('menuitemcheckbox', { name: 'Показывать источник на видео' })
  await start(page)
  await box.hover()
  await expect(box.locator('button.source')).toHaveCount(0)
  await box.getByRole('button', { name: 'Настройки', exact: true }).click()
  await menu.getByRole('menuitem', { name: 'Статистика воспроизведения' }).click()
  await expect(toggle).not.toBeChecked()
  await toggle.click()
  await expect(toggle).toBeChecked()
  await page.keyboard.press('Escape')
  await box.hover()
  await expect(badge).toBeVisible()
  await page.reload()
  await start(page)
  await box.hover()
  await badge.click()
  await expect(menu.locator('dd').first()).toHaveText('С сервера')
  await expect(toggle).toBeChecked()
  await toggle.press('Space')
  await expect(toggle).not.toBeChecked()
  await page.keyboard.press('Escape')
  await box.hover()
  await expect(box.locator('button.source')).toHaveCount(0)
})

test('Выбор качества HLS и возврат к автоматическому режиму в ленте', async ({ page }) => {
  const server = await open(page, { hls: true })
  await start(page)
  const box = player(page)
  const settings = box.getByRole('button', { name: 'Настройки', exact: true })
  for (const choice of [/240p/, /Авто/]) {
    await box.hover()
    await settings.click()
    await page.getByRole('menuitem', { name: /Качество/ }).click()
    await page.getByRole('menuitemradio', { name: choice }).click()
    await expect(page.getByTestId('player-settings')).toBeHidden()
  }
  expect(server.requests.hls).toBeGreaterThan(0)
  expect(server.requests.mp4).toBe(0)
})
test('При сбое HLS остается прямой MP4 без устаревшего меню качества', async ({ page }) => {
  await open(page, { hls: true, hlsBreaksAfter: 0 })
  await start(page)
  await expect.poll(async () => (await state(page)).src).toContain('/static/web-videos/')
  const box = player(page)
  await box.hover()
  await box.getByRole('button', { name: 'Настройки', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: /Скорость/ })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: /Качество/ })).toHaveCount(0)
})
test('При Tor отмена предупреждения оставляет видео без источника', async ({ page }) => {
  const server = await open(page)
  await patchStore(page, 'tor', { available: true, enabled: true })
  const box = player(page)
  const startButton = box.getByRole('button', { name: 'Смотреть', exact: true })
  await startButton.click()
  await box.getByRole('button', { name: 'Отмена' }).click()
  await expect(startButton).toBeVisible()
  expect((await state(page)).src).toBe('')
  expect(server.requests).toEqual({ mp4: 0, hls: 0 })
})
test('Одиночное аудио во встройке запускается без кнопок видео', async ({ page }) => {
  await open(page, { audioOnly: true, hls: true }, '/embed/post/' + txid)
  await start(page)
  const box = player(page)
  await box.hover()
  await expect(box.locator('.wave')).toBeVisible()
  await expect(box.getByRole('button', { name: /Полноэкранный режим/ })).toHaveCount(0)
})
test.describe('Сенсорное управление', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 640 } })
  test('Пропорции вертикального ролика', async ({ page }) => {
    await open(page, { portrait: true })
    const box = player(page)
    await expect
      .poll(async () => {
        const b = (await box.boundingBox())!
        return b.height / b.width
      })
      .toBeCloseTo(256 / 144, 1)
  })
  test('Двойное касание и меню на узком экране', async ({ page }) => {
    await open(page)
    const box = player(page)
    await box.getByRole('button', { name: 'Смотреть', exact: true }).tap()
    await expect.poll(async () => (await state(page)).time).toBeGreaterThan(0)
    const b = (await box.boundingBox())!
    const x = b.x + b.width * 0.85,
      y = b.y + b.height * 0.55
    await page.touchscreen.tap(x, y)
    await page.touchscreen.tap(x, y)
    await expect.poll(async () => (await state(page)).time, { timeout: 3000 }).toBeGreaterThan(10)
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height * 0.5)
    expect(await box.locator('time').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await box.getByRole('button', { name: 'Настройки', exact: true }).tap()
    const menu = page.getByTestId('player-settings')
    await menu.getByRole('menuitem', { name: /Статистика/ }).tap()
    await expect(menu.locator('dd').first()).toBeVisible()
    const toggle = menu.getByRole('menuitemcheckbox')
    await toggle.tap()
    await expect(toggle).toBeChecked()
    expect(await menu.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await page.touchscreen.tap(8, 24)
    await expect(menu).toBeHidden()
  })
})

test('В узкой карточке счетчик помещается целиком, громкость доступна из настроек', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await open(page)
  await start(page)
  const box = player(page)
  await box.hover()
  await box.getByRole('button', { name: /Пауза/ }).click()
  expect(await box.locator('time').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  const settings = box.getByRole('button', { name: 'Настройки', exact: true })
  await settings.click()
  const menu = page.getByTestId('player-settings')
  const slider = menu.getByRole('slider', { name: 'Громкость' })
  await slider.fill('35')
  await expect
    .poll(() => box.locator('video').evaluate((el: HTMLVideoElement) => el.volume))
    .toBeCloseTo(0.35, 2)
  await menu.getByRole('menuitem', { name: 'Горячие клавиши' }).click()
  await expect(menu).toBeHidden()
  await box.getByRole('button', { name: 'Закрыть' }).click()
  await page.setViewportSize({ width: 1280, height: 820 })
  await expect(box.getByRole('slider', { name: 'Громкость' })).toHaveValue('35')
})

test('Настройки и показатели сети остаются доступны в полноэкранном режиме', async ({ page }) => {
  await open(page)
  await start(page)
  const box = player(page)
  await box.hover()
  await box.getByRole('button', { name: /Полноэкранный режим/ }).click()
  await expect(box).toHaveClass(/wide/)
  await box.hover()
  await box.getByRole('button', { name: 'Настройки', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Статистика воспроизведения' }).click()
  const menu = box.getByTestId('player-settings')
  await expect(menu.locator('dd').first()).toHaveText('С сервера')
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  if (await box.getByRole('button', { name: /Выход из полноэкранного режима/ }).count()) {
    await box.hover()
    await box.getByRole('button', { name: /Выход из полноэкранного режима/ }).click()
  }
  await expect(box).not.toHaveClass(/wide/)
})

test('Полный Orbit загружает плееры нескольких карточек одновременно', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('bastyon_design', 'orbit'))
  await useMockNode(page, {
    profiles: [{ address, name: 'Студия маршрутов' }],
    posts: ['a', 'b', 'c'].map((id) => ({
      address,
      txid: id.repeat(64),
      message: 'Маршрут ' + id,
      type: 'video',
      url: VIDEO_URL,
    })),
  })
  await useMockPeerTube(page)
  await page.goto('/')
  await expect(player(page)).toHaveCount(3, { timeout: 30000 })
  await expect(page.locator('[data-kind="error"]')).toHaveCount(0)
})

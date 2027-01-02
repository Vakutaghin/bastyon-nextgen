import { skipWithoutWebKitMedia } from './support/webkit-media'
import { test, expect, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import {
  useMockPeerTube,
  VIDEO_URL,
  VIDEO_ID,
  type MockPeerTubeOptions,
} from './support/mock-peertube'

test.use({ locale: 'ru-RU' })
const entry = '/src/designs/orbit/feed.html#'
const txid = 'e'.repeat(64)
const address = 'POrbitViews11111111111111111111111'
async function seed(page: Page, options: MockPeerTubeOptions, type = 'video') {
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
        type,
        caption: 'Дорога к горному озеру',
        message: 'Путешествие',
        url: VIDEO_URL,
      },
      {
        address,
        txid: 'd'.repeat(64),
        type: 'video',
        message: 'Скрыто',
        url: VIDEO_URL + '-private',
        settings: { f: '1' },
      },
      { address, txid: 'a'.repeat(64), message: 'Без видео' },
    ],
    comments: [],
  })
  await useMockPeerTube(page, options)
}

for (const width of [320, 1440]) {
  test(
    'Orbit показывает число под видео и точное значение в открытом посте, ширина ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 850 })
      const requests: string[] = []
      page.on('request', (request) => {
        const path = new URL(request.url()).pathname
        if (
          path.endsWith('/videos/' + VIDEO_ID) ||
          path.endsWith('/videos/' + VIDEO_ID + '-private') ||
          path.endsWith('/views')
        )
          requests.push(path)
      })
      await seed(page, { views: 1234 })
      await page.goto(entry + '/')
      const main = page.getByRole('main')
      const count = main.getByTestId('post-views')
      await expect(count).toHaveAccessibleName(/^1\s234 просмотра$/, { timeout: 25000 })
      await expect(count).toHaveText(/1,2\sтыс\./)
      await expect(main.getByTestId('orbit-player')).toBeVisible()
      const details = main.getByTestId('video-details')
      await expect(details.getByTestId('video-download-240')).toBeVisible()
      expect(await details.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      const rect = await count.boundingBox()
      expect(rect!.x + rect!.width).toBeLessThanOrEqual(width)
      expect(rect!.height).toBeLessThan(30)
      const card = main.locator('.post-card').filter({ has: page.getByTestId('post-views') })
      await card.getByRole('link', { name: 'Открыть пост', exact: true }).click()
      await expect(page.getByRole('dialog').getByTestId('post-views')).toHaveText('1 234 просмотра')
      expect(requests).toHaveLength(1)
      expect(requests[0]).toContain('/videos/' + VIDEO_ID)
    }
  )
}

test('Orbit на странице эфира показывает зрителей вместо всех просмотров', async ({ page }) => {
  await seed(page, { views: 9876, liveViewers: 12 }, 'stream')
  await page.goto(entry + '/post/' + txid)
  await expect(page.getByTestId('post-views')).toHaveText('12 смотрят сейчас')
  await expect(page.getByTestId('video-download-240')).toHaveCount(0)
})

test('Orbit без числа просмотров не показывает фиктивный счетчик', async ({ page }) => {
  await seed(page, {})
  await page.goto(entry + '/post/' + txid)
  await expect(page.getByTestId('orbit-player').locator('img.cover')).toBeVisible()
  await expect(page.getByTestId('post-views')).toHaveCount(0)
})

for (const orbit of [false, true]) {
  const theme = orbit ? 'Orbit' : 'Classic'
  test(
    theme + ' сохраняет панель под видео, во весь экран она снова скрывается',
    async ({ page }) => {
      skipWithoutWebKitMedia()
      test.setTimeout(60000)
      await seed(page, { views: 4369 })
      await page.goto((orbit ? entry : '') + '/post/' + txid)
      await page.getByTestId('video-download-240').first().waitFor({ timeout: 25000 })
      if (!orbit) await page.getByRole('button', { name: 'Понятно' }).click()
      const video = page.locator('video').first()
      const box = video.locator('xpath=ancestor::div[@tabindex="0"][1]')
      const play = box.getByRole('button', { name: 'Смотреть', exact: true })
      const bar = box.getByRole('slider', { name: 'Перемотка' })
      await play.click()
      await box.hover()
      await box.getByRole('button', { name: 'Настройки', exact: true }).click()
      const toggle = page.getByRole('menuitemcheckbox', {
        name: 'Всегда показывать панель управления',
      })
      await expect(toggle).not.toBeChecked()
      await toggle.click()
      await expect(toggle).toBeChecked()
      await page.keyboard.press('Escape')
      await expect(box).toHaveClass(/pinned/)
      await page.reload()
      await play.click()
      await expect(box).toHaveClass(/pinned/)
      await page.mouse.move(0, 0)
      await expect
        .poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime), { timeout: 12000 })
        .toBeGreaterThan(4)
      await expect(bar).toBeVisible()
      const picture = (await video.boundingBox())!
      const track = (await bar.boundingBox())!
      expect(track.y).toBeGreaterThanOrEqual(picture.y + picture.height - 1)
      await page.mouse.click(track.x + track.width / 2, track.y + track.height / 2)
      await expect
        .poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime), { timeout: 12000 })
        .toBeGreaterThan(14)
      await box.getByRole('button', { name: /Полноэкранный режим/ }).click()
      await expect(box).not.toHaveClass(/pinned/)
      await expect(bar).toBeHidden({ timeout: 7000 })
      await box.hover()
      await box.getByRole('button', { name: /Выход из полноэкранного режима/ }).click()
      await expect(box).toHaveClass(/pinned/)
    }
  )
}

test.describe('Панель на телефоне', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 680 } })
  for (const orbit of [false, true]) {
    const theme = orbit ? 'Orbit' : 'Classic'
    test(theme + ' оставляет таймер и перемотку под кадром', async ({ page }) => {
      skipWithoutWebKitMedia()
      test.setTimeout(45000)
      await seed(page, { views: 4369 })
      await page.goto((orbit ? entry : '') + '/post/' + txid)
      if (!orbit) await page.getByRole('button', { name: 'Понятно' }).tap()
      const video = page.locator('video').first()
      const box = video.locator('xpath=ancestor::div[@tabindex="0"][1]')
      await box.getByRole('button', { name: 'Смотреть', exact: true }).tap()
      await expect
        .poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime), { timeout: 12000 })
        .toBeGreaterThan(0.3)
      const rect = (await box.boundingBox())!
      const gear = box.getByRole('button', { name: 'Настройки', exact: true })
      if (!(await gear.isVisible()))
        await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height * 0.7)
      await gear.tap()
      await page
        .getByRole('menuitemcheckbox', { name: 'Всегда показывать панель управления' })
        .tap()
      await page.touchscreen.tap(5, 20)
      await expect(box).toHaveClass(/pinned/)
      await expect
        .poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime), { timeout: 12000 })
        .toBeGreaterThan(5)
      const timer = box.getByText(/0:\d\d\s*\/\s*0:30/)
      const bar = box.getByRole('slider', { name: 'Перемотка' })
      await expect(timer).toBeVisible()
      const bottom = await video.evaluate((v) => v.getBoundingClientRect().bottom)
      expect((await timer.boundingBox())!.y).toBeGreaterThanOrEqual(bottom)
      const track = (await bar.boundingBox())!
      expect(track.y).toBeGreaterThanOrEqual(bottom)
      expect(track.y + track.height).toBeLessThanOrEqual((await timer.boundingBox())!.y)
      await page.touchscreen.tap(track.x + track.width / 2, track.y + track.height / 2)
      await expect
        .poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime))
        .toBeGreaterThan(14)
    })
  }
})

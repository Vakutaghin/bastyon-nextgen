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
})

test('Orbit без числа просмотров не показывает фиктивный счетчик', async ({ page }) => {
  await seed(page, {})
  await page.goto(entry + '/post/' + txid)
  await expect(page.getByTestId('orbit-player').locator('img.cover')).toBeVisible()
  await expect(page.getByTestId('post-views')).toHaveCount(0)
})

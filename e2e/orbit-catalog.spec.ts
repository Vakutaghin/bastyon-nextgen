import { patchStore } from './support/orbit-store'
import { test, expect, type Page } from '@playwright/test'
import { useMockNode, type MockNodeData } from './support/mock-node'
import { useChapters, book, ALICE, part } from './support/mock-album'
import { useMockPeerTube, VIDEO_URL } from './support/mock-peertube'
import { skipWithoutWebKitMedia } from './support/webkit-media'

const entry = '/src/designs/orbit/feed.html#'
const first = '1'.repeat(64)
const second = '2'.repeat(64)
const data: MockNodeData = {
  profiles: [ALICE],
  subscribes: [ALICE.address],
  posts: [
    {
      address: ALICE.address,
      txid: first,
      caption: 'Горный маршрут',
      type: 'video',
      message: 'Описание маршрута',
      url: VIDEO_URL,
    },
    {
      address: ALICE.address,
      txid: second,
      caption: 'Острова',
      type: 'video',
      message: 'Вторая часть',
      url: VIDEO_URL,
    },
    {
      address: ALICE.address,
      txid: '3'.repeat(64),
      caption: 'Утро',
      type: 'audio',
      message: '',
      url: part(4),
    },
    ...book(2).posts,
    {
      address: ALICE.address,
      txid: '4'.repeat(64),
      caption: 'Закрытая запись',
      type: 'audio',
      message: '',
      url: part(5),
      settings: { f: '1' },
    },
  ],
  comments: [],
}
async function open(page: Page, path: string) {
  await useMockNode(page, data)
  await useMockPeerTube(page)
  const audio = await useChapters(page)
  await page.goto(entry + path)
  await expect(page.getByTestId('play-all')).toBeVisible({ timeout: 24000 })
  return audio
}
const videoPlaying = (page: Page) =>
  expect
    .poll(
      () =>
        page
          .locator('video')
          .first()
          .evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0.1)
          .catch(() => false),
      { timeout: 16000 }
    )
    .toBe(true)
test('Разделы запоминают вид по отдельности, поиск и сортировка сохраняются в ссылке', async ({
  page,
}) => {
  await open(page, '/?feedMode=video')
  const cards = page.getByTestId('video-card')
  await expect(cards).toHaveCount(2)
  await page.getByRole('button', { name: 'Лучшее за неделю' }).click()
  await expect(page).toHaveURL(/video\?sort=best$/)
  const search = page.getByTestId('video-search')
  await search.fill(' Острова ')
  await search.press('Enter')
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('Острова')
  await search.fill('Нет такого ролика')
  await search.press('Enter')
  await expect(page.getByText('Ничего не нашлось')).toBeVisible()
  await search.press('Escape')
  await expect(cards).toHaveCount(2)
  await page.getByRole('button', { name: 'Постами' }).click()
  const list = page.getByTestId('media-post-list')
  await expect(list.getByTestId('orbit-player')).toHaveCount(2)
  await page.reload()
  await expect(list.getByTestId('orbit-player')).toHaveCount(2)
  await page.getByRole('button', { name: 'Аудио', exact: true }).first().click()
  await expect(page.getByTestId('track-row')).toHaveCount(2)
  await page.getByRole('button', { name: 'Постами' }).click()
  await expect(list).toContainText('Моя аудиокнига')
  await expect(list).not.toContainText('Горный маршрут')
  await page.getByRole('button', { name: 'Списком треков' }).click()
  await expect(page.getByTestId('track-row')).toHaveCount(2)
})
test('Одиночный ролик играет в окне над сеткой и закрывается по Escape', async ({ page }) => {
  skipWithoutWebKitMedia()
  await open(page, '/video')
  await page.getByTestId('video-card').first().getByRole('link').first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Описание маршрута')
  await videoPlaying(page)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(/#\/video$/)
  await expect(page.getByTestId('video-grid')).toBeVisible()
})
test('Далее перелистывает посты, отменяет автопереход и возвращает к списку', async ({ page }) => {
  skipWithoutWebKitMedia()
  await open(page, '/video?sort=best')
  await page.getByTestId('play-all').click()
  await expect(page).toHaveURL(new RegExp(first + '\\?queue=1$'))
  const next = page.getByTestId('up-next')
  await expect(next).toBeVisible()
  await videoPlaying(page)
  const end = () =>
    page
      .locator('video')
      .first()
      .evaluate((v: HTMLVideoElement) => (v.currentTime = v.duration - 0.2))
  await end()
  await expect(next.getByRole('status')).toContainText('Острова')
  await next.getByText('Отмена').click()
  await expect(next.getByRole('status')).toBeHidden()
  await next.getByRole('button', { name: 'Следующий', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(second + '\\?queue=1$'))
  await expect(next.locator('[aria-current]')).toContainText('Острова')
  await next.getByRole('button', { name: 'Предыдущий' }).click()
  await expect(page).toHaveURL(new RegExp(first + '\\?queue=1$'))
  await videoPlaying(page)
  await end()
  await expect(page).toHaveURL(new RegExp(second + '\\?queue=1$'), { timeout: 12000 })
  await next.getByTestId('up-next-source').click()
  await expect(page).toHaveURL(/video\?sort=best$/)
  await expect(page.getByRole('button', { name: 'Лучшее за неделю' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
})
test('Аудио запускается с выбранной книги, сохраняет главы и пропускает закрытые записи', async ({
  page,
}) => {
  const audio = await open(page, '/audio')
  await page.getByRole('button', { name: 'Аудиокниги' }).click()
  await expect(page).toHaveURL(/audio\?rubric=audiobooks$/)
  const rows = page.getByTestId('track-row')
  await expect(rows).toHaveCount(2)
  await rows.last().getByRole('button', { name: 'Играть', exact: true }).click()
  const mini = page.getByTestId('mini-player')
  await expect(mini).toContainText('Глава 1')
  await expect.poll(() => audio.played.length).toBeGreaterThan(0)
  await mini.getByRole('button', { name: 'Очередь' }).click()
  const queue = page.getByTestId('mini-player-queue')
  await expect(queue.getByRole('listitem')).toHaveCount(3)
  await expect(queue).toContainText('Утро')
  await expect(queue).toContainText('Глава 2')
  await expect(queue).not.toContainText('Закрытая запись')
  await expect(queue.getByTestId('mini-player-source')).toHaveText('Аудиокниги')
})

test('Видео из меню запускается и повторяется без перехода на другой пост', async ({ page }) => {
  skipWithoutWebKitMedia()
  await open(page, '/video')
  await page.getByTestId('video-card').last().getByRole('button', { name: 'Действия' }).click()
  await page.getByRole('menuitem', { name: 'Играть следующим' }).click()
  const panel = page.getByTestId('up-next')
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('listitem')).toHaveCount(1)
  await panel.getByRole('button', { name: 'Повтор выключен' }).click()
  await panel.getByRole('button', { name: 'Повторять всё' }).click()
  await videoPlaying(page)
  const v = page.locator('video').first()
  await v.evaluate((el: HTMLVideoElement) => (el.currentTime = el.duration - 0.25))
  await expect
    .poll(() => v.evaluate((el: HTMLVideoElement) => el.currentTime < 5 && !el.paused))
    .toBe(true)
  await panel.getByRole('button', { name: 'Ещё' }).click()
  await page.getByRole('menuitem', { name: 'Закрыть очередь' }).click()
  await expect(panel).toBeHidden()
  await videoPlaying(page)
})
test('Поиск аудио сопоставляет результат PeerTube и публикацию, очистка возвращает рубрику', async ({
  page,
}) => {
  await open(page, '/audio?rubric=music')
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  }
  await page.route(
    /\/(peertube\/roys|api\/v1\/search\/videos|rpc(-ex)?\/searchlinks)\b/,
    (route) => {
      const request = route.request()
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      if (request.url().includes('search/videos'))
        return route.fulfill({ headers, json: { data: [{ uuid: 'chapter-4' }] } })
      const result = request.url().includes('searchlinks')
        ? [{ txid: '3'.repeat(64) }]
        : ['video.e2e.test']
      return route.fulfill({ headers, json: { result: 'success', data: result } })
    }
  )
  const search = page.getByTestId('audio-search')
  await search.fill('Утро')
  await search.press('Enter')
  await expect(page.getByTestId('track-row')).toHaveCount(1)
  await expect(page.getByTestId('track-row')).toContainText('Утро')
  await page.getByRole('button', { name: 'Очистить', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Музыка', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
})
test('Аудио и видео в одной очереди переключаются между мини-плеером и постом', async ({
  page,
}) => {
  skipWithoutWebKitMedia()
  await open(page, '/audio')
  await page.getByTestId('play-all').click()
  const toggle = page.getByTestId('mini-player-toggle')
  await expect(toggle).toHaveAttribute('aria-label', 'Пауза', { timeout: 12000 })
  await toggle.click()
  await page.getByRole('button', { name: 'Видео', exact: true }).first().click()
  await page.getByTestId('video-card').first().getByRole('button', { name: 'Действия' }).click()
  await page.getByRole('menuitem', { name: 'Играть следующим' }).click()
  await page.getByTestId('mini-player').getByRole('button', { name: 'Следующий' }).click()
  const panel = page.getByTestId('up-next')
  await expect(panel).toBeVisible()
  await expect(toggle).toBeHidden()
  await videoPlaying(page)
  await panel.getByRole('button', { name: 'Следующий' }).click()
  await expect(panel).toBeHidden()
  await expect(page.getByTestId('mini-player')).toContainText('Глава 1')
})
test('Подписки доступны после входа, приватные разделы ведут на существующие страницы', async ({
  page,
}) => {
  await open(page, '/video')
  const nav = page.getByRole('navigation', { name: 'Видео', exact: true })
  await nav.getByText('Подписки').click()
  await expect(page.getByRole('dialog', { name: 'Войти' })).toBeVisible()
  await page.keyboard.press('Escape')
  await patchStore(page, 'auth', {
    address: 'PTestCatalogReader',
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: { address: 'PTestCatalogReader', name: 'example_viewer', id: 12 },
  })
  await nav.getByRole('link', { name: 'Подписки' }).click()
  await expect(page).toHaveURL(/#\/video\/subscriptions$/)
  await expect(page.getByTestId('video-card')).toHaveCount(2)
  await expect(nav.getByRole('link', { name: 'Загруженные' })).toHaveAttribute(
    'href',
    '#/my-videos'
  )
  await expect(nav.getByRole('link', { name: 'Смотреть позже' })).toHaveAttribute(
    'href',
    '#/video/later'
  )
})

test('Нет сети, возврат и смена аккаунта при активной очереди', async ({ page }) => {
  await open(page, '/video')
  await page.context().setOffline(true)
  await expect(page.getByText('Нет сети', { exact: true })).toBeVisible()
  await page.context().setOffline(false)
  await expect(page.getByText('Нет сети', { exact: true })).toBeHidden()
  await patchStore(page, 'auth', {
    address: 'PTestCatalogReader',
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: { address: 'PTestCatalogReader', name: 'example_viewer', id: 12 },
  })
  await page.getByTestId('play-all').click()
  await expect(page.getByTestId('up-next')).toBeVisible()
  await page.getByTestId('up-next-source').click()
  const queue = page.getByRole('button', { name: 'Очередь', exact: true })
  await expect(queue).toBeVisible()
  await queue.click()
  await expect(page.getByTestId('up-next')).toBeVisible()
  await patchStore(page, 'auth', { address: 'PTestCatalogReaderTwo', accountEpoch: 2 })
  await expect(page).toHaveURL(/#\/$/)
  await page.locator('aside nav').getByRole('button', { name: 'Видео', exact: true }).click()
  await expect(page.getByTestId('video-card')).toHaveCount(2)
  await expect(queue).toHaveCount(0)
})

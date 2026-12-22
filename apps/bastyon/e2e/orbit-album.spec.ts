import { test, expect, type Page } from '@playwright/test'
import { book, BOOK, ALICE, useChapters, part } from './support/mock-album'
import { useMockNode } from './support/mock-node'
import { useMockPeerTube, VIDEO_URL } from './support/mock-peertube'
import { patchStore } from './support/orbit-store'
import { skipFileWithoutWebKitMedia } from './support/webkit-media'

skipFileWithoutWebKitMedia()
const entry = '/src/designs/orbit/feed.html#/'
const mini = (page: Page) => page.getByTestId('mini-player')
const toggle = (page: Page) => page.getByTestId('mini-player-toggle')
const album = (page: Page) => page.getByTestId('post-audios').first()
const rows = (page: Page) => album(page).getByTestId('post-audio-row')
async function open(page: Page, count = 3, path = '') {
  await useMockNode(page, book(count))
  const server = await useChapters(page)
  await page.goto(entry + path)
  await expect(album(page)).toBeVisible({ timeout: 20000 })
  return server
}

test('Автопереход по главам, выбор, перемотка и продолжение книги после перезагрузки', async ({
  page,
}) => {
  const server = await open(page)
  await expect(album(page)).toContainText('3 записи')
  await expect(page.getByTestId('orbit-player')).toHaveCount(0)
  await rows(page).first().click()
  await expect(rows(page).nth(1)).toHaveAttribute('aria-current', 'true', { timeout: 15000 })
  await expect(mini(page)).toContainText('Глава 2')
  await toggle(page).click()
  await expect(toggle(page)).toHaveAttribute('aria-label', 'Играть')
  await mini(page).getByRole('slider').press('Home')
  await mini(page).getByRole('slider').press('ArrowRight')
  await expect(album(page).getByRole('slider')).toHaveValue('1')
  expect(server.played.slice(0, 2)).toEqual(['chapter-1', 'chapter-2'])
  await page.reload()
  await expect(album(page)).toContainText('Продолжить: Глава 2')
  await album(page).getByTestId('post-audios-play').click()
  await expect(rows(page).nth(1)).toHaveAttribute('aria-current', 'true')
  await mini(page).getByRole('button', { name: 'Следующий' }).click()
  await expect(rows(page).nth(2)).toHaveAttribute('aria-current', 'true')
  await mini(page).getByRole('button', { name: 'Предыдущий' }).click()
  await expect(rows(page).nth(1)).toHaveAttribute('aria-current', 'true')
})

test('Смена страницы сохраняет плеер, очередь поддерживает перемешивание и повтор', async ({
  page,
}) => {
  await open(page, 10)
  await rows(page).nth(2).click()
  await expect(toggle(page)).toHaveAttribute('aria-label', 'Пауза')
  await toggle(page).click()
  const root = await mini(page).elementHandle()
  await mini(page).getByRole('button', { name: 'Открыть публикацию' }).click()
  await expect(page).toHaveURL(entry + 'post/' + BOOK)
  await expect(rows(page)).toHaveCount(10)
  await page.goBack()
  await expect(rows(page)).toHaveCount(5)
  expect(await root?.evaluate((el) => el.isConnected)).toBe(true)
  await expect(toggle(page)).toHaveAttribute('aria-label', 'Играть')
  await mini(page).getByRole('button', { name: 'Очередь' }).click()
  const q = page.getByTestId('mini-player-queue')
  await expect(q.locator('li')).toHaveCount(10)
  await q.getByRole('button', { name: 'Перемешать' }).click()
  await expect(q.locator('li').first()).toContainText('Глава 3')
  await q.getByRole('button', { name: 'Перемешать' }).click()
  for (const name of ['Повтор выключен', 'Повторять всё', 'Повторять один'])
    await q.getByRole('button', { name }).click()
  await q.locator('li').nth(5).getByRole('button').click()
  await expect(q).toBeHidden()
  await expect(mini(page)).toContainText('Глава 6')
  await mini(page).getByRole('button', { name: 'Ещё' }).click()
  await page.getByRole('menuitem', { name: 'Закрыть плеер' }).click()
  await expect(mini(page)).toHaveCount(0)
  await expect(album(page)).toContainText('Продолжить: Глава 6')
})

test('Встроенный альбом играет без панели приложения', async ({ page }) => {
  await open(page, 8, 'embed/post/' + BOOK)
  await expect(rows(page)).toHaveCount(8)
  await rows(page).nth(5).click()
  await expect(album(page).getByTestId('post-audios-play')).toHaveAttribute('aria-label', 'Пауза')
  await expect(rows(page).nth(6)).toHaveAttribute('aria-current', 'true', { timeout: 15000 })
  await expect(mini(page)).toHaveCount(0)
})

test('Tor требует согласие на прямую загрузку звука', async ({ page }) => {
  const server = await open(page)
  await patchStore(page, 'tor', { available: true, enabled: true })
  await rows(page).first().click()
  await expect(page.getByTestId('mini-player-tor')).toBeVisible()
  expect(server.played).toEqual([])
  await page.getByTestId('mini-player-tor').getByRole('button').click()
  await expect(toggle(page)).toHaveAttribute('aria-label', 'Пауза')
  expect(server.played[0]).toEqual('chapter-1')
})

test('Аудио и видео по очереди забирают звук, одиночный трек добавляется в очередь', async ({
  page,
}) => {
  const data = book(10)
  data.posts.push(
    {
      address: ALICE.address,
      txid: 'b'.repeat(64),
      message: 'Фильм',
      type: 'video',
      url: VIDEO_URL,
    },
    {
      address: ALICE.address,
      txid: 'c'.repeat(64),
      caption: 'Бонус',
      message: 'Финал',
      type: 'audio',
      url: part(11),
    }
  )
  await useMockNode(page, data)
  await useMockPeerTube(page)
  await useChapters(page)
  await page.goto(entry)
  await rows(page).first().click()
  await expect(toggle(page)).toHaveAttribute('aria-label', 'Пауза')
  const box = page.locator('.post-card').filter({ hasText: 'Фильм' }).first()
  await box.getByRole('button', { name: 'Смотреть', exact: true }).click()
  const paused = () => box.locator('video').evaluate((v: HTMLVideoElement) => v.paused)
  await expect.poll(paused).toBe(false)
  await expect(toggle(page)).toHaveAttribute('aria-label', 'Играть')
  await toggle(page).click()
  await expect.poll(paused).toBe(true)
  await toggle(page).click()
  await page
    .locator('.post-card')
    .filter({ hasText: 'Бонус' })
    .getByRole('button', { name: 'В конец очереди' })
    .click()
  await page.getByRole('menuitem', { name: 'Играть следующим' }).click()
  await mini(page).getByRole('button', { name: 'Следующий' }).click()
  await expect(mini(page)).toContainText('Бонус')
})

test.describe('Узкий экран', () => {
  test.use({ viewport: { width: 320, height: 720 }, hasTouch: true })
  test('Панель над навигацией, длинный альбом раскрывается, очередь помещается', async ({
    page,
  }) => {
    await open(page, 30)
    await expect(rows(page)).toHaveCount(5)
    await album(page).getByRole('button', { name: 'Показать все: 30' }).tap()
    await expect(rows(page)).toHaveCount(30)
    await rows(page).nth(12).tap()
    await expect(toggle(page)).toHaveAttribute('aria-label', 'Пауза')
    await toggle(page).tap()
    const rect = (await mini(page).boundingBox())!
    const nav = (await page.locator('nav[data-screen-edge="bottom"]').boundingBox())!
    expect(rect.y + rect.height).toBeLessThanOrEqual(nav.y)
    expect(await mini(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await mini(page).getByRole('button', { name: 'Очередь' }).tap()
    const q = page.getByTestId('mini-player-queue')
    await expect(q.locator('[aria-current]')).toBeInViewport()
    expect(await q.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await page.keyboard.press('Escape')
    await expect(q).toBeHidden()
  })
})

test('Переход по названию очереди и возврат в ленту не прерывают активный звук', async ({
  page,
}) => {
  await open(page, 10)
  await rows(page).first().click()
  await expect(toggle(page)).toHaveAttribute('aria-label', 'Пауза')
  await mini(page).getByRole('button', { name: 'Очередь' }).click()
  await page.getByTestId('mini-player-source').click()
  await expect(page).toHaveURL(entry + 'post/' + BOOK)
  await expect(rows(page)).toHaveCount(10)
  await expect(toggle(page)).toHaveAttribute('aria-label', 'Пауза')
  await page.goBack()
  await expect(page).toHaveURL(entry)
  await expect(toggle(page)).toHaveAttribute('aria-label', 'Пауза')
  await expect(mini(page)).not.toContainText('Глава 1', { timeout: 12000 })
})

test('Ошибку загрузки можно исправить повтором в панели', async ({ page }) => {
  await useMockNode(page, book(3))
  const server = await useChapters(page)
  const url = 'https://video.e2e.test/static/chapter-1.mp3'
  await page.route(url, (route) => route.abort())
  await page.goto(entry)
  await rows(page).first().click()
  await expect(mini(page).getByRole('alert')).toBeVisible({ timeout: 15000 })
  await page.unroute(url)
  await mini(page).getByRole('button', { name: 'Повторить' }).click()
  await expect(toggle(page)).toHaveAttribute('aria-label', 'Пауза')
  expect(server.played[0]).toBe('chapter-1')
})

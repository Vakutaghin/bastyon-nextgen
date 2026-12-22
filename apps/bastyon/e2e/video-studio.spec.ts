import { test, expect, type Page } from '@playwright/test'
import { useMockNode, type MockNodeData } from './support/mock-node'
import {
  CORS,
  HOST,
  SERVER_COVER,
  useVideoServer,
  type SentCover,
} from './support/mock-video-server'
import { skipWithoutWebKitMedia } from './support/webkit-media'

/**
 * «Медиастудия», как творческая студия YouTube: файл выбран — загрузка идёт,
 * окно сворачивается в плашку «Загрузки», по приложению можно ходить; когда
 * видео загружено, название уходит на сервер, а «Создать пост» открывает
 * редактор с прикреплённым видео. Нода и видеосервер подменные: ответ на
 * загрузку тест придерживает, пока не уйдёт со страницы. Обложка — первый
 * кадр, снятый в окне из файла, кадр с ленты или своя картинка.
 */

const MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const ALICE = { address: 'PAmockAlice1111111111111111111111', name: 'tester_alice' }
const DATA: MockNodeData = { profiles: [ALICE], posts: [], comments: [] }

function expectJpegCover(cover: SentCover | undefined, browserName: string): void {
  expect(cover).toMatchObject({ thumbnail: true, preview: true, type: 'image/jpeg' })
  if (browserName === 'chromium') expect(cover!.jpegBytes).toBe(true)
}

/** Ползунок по ленте кадров: отпустили на `seconds`. */
async function pickFrame(page: Page, seconds: number): Promise<void> {
  await page.getByTestId('video-cover-range').evaluate((el, value) => {
    const input = el as HTMLInputElement
    input.value = String(value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, seconds)
}

async function signIn(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Войти' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Вход в аккаунт' })
  await dialog.locator('input, textarea').first().fill(MNEMONIC)
  await dialog.getByRole('button', { name: 'Войти' }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
}

test('загрузка в фоне: свернуть, уйти со страницы, затем «Опубликовать» — окно ролика с формой поста', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await useMockNode(page, DATA)
  const server = await useVideoServer(page)
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await signIn(page)
  await page.goto('/my-videos')
  await expect(page.getByRole('heading', { name: 'Медиастудия', level: 1 })).toBeVisible({
    timeout: 30_000,
  })
  await expect(page.getByText('Здесь появятся видео и аудио, которые вы загрузите.')).toBeVisible({
    timeout: 20_000,
  })
  // Круглой кнопки сжатия больше нет.
  await expect(page.getByRole('button', { name: /Сжатие видео/ })).toHaveCount(0)

  await page.getByRole('button', { name: 'Загрузить', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Загрузка видео или звука' })
  await expect(dialog).toBeVisible()
  await dialog.locator('input[type="file"]').setInputFiles('e2e/fixtures/test-video.mp4')

  const title = page.getByLabel('Название')
  await expect(title).toHaveValue('test-video')
  await title.fill('Море в июле')
  await expect(page.getByText(/Загрузка: \d+\s?%/).first()).toBeVisible()

  // Свернуть: окно закрыто, загрузка идёт в плашке — и после ухода со страницы.
  await page.getByRole('button', { name: 'Свернуть' }).click()
  const panel = page.getByRole('region', { name: 'Загрузки' })
  await expect(panel).toContainText('Загружается: 1')
  // Переход внутри приложения (логотип ведёт в ленту), без перезагрузки страницы.
  await page.getByRole('button', { name: 'Bastyon NextGen' }).first().click()
  await expect(page).not.toHaveURL(/my-videos/)
  await expect(panel).toContainText('Море в июле')

  server.release()
  await expect(panel).toContainText('Загрузки завершены', { timeout: 20_000 })
  await expect.poll(() => server.renamed).toEqual(['Море в июле'])

  // Окно ролика и есть форма поста (06eef523): «Опубликовать» у готовой
  // загрузки открывает его, второго окна «Новый пост» нет.
  await panel.getByRole('button', { name: 'Опубликовать' }).click()
  const post = page.getByRole('dialog', { name: 'Море в июле' })
  await expect(post).toBeVisible()
  await expect(post.getByLabel('Название')).toHaveValue('Море в июле')
  await expect(post.getByLabel('Описание')).toBeVisible()
  await expect(post.getByRole('button', { name: 'Сохранить без поста' })).toBeVisible()
  // Без тега пост не уйдёт — и причина видна рядом с кнопкой, а не серая кнопка молча.
  const publish = post.getByRole('button', { name: 'Опубликовать' })
  await expect(publish).toBeDisabled()
  await expect(post.getByText('Добавьте хотя бы один тег')).toBeVisible()
  await post.getByLabel('Добавьте теги…').fill('море')
  await post.getByLabel('Добавьте теги…').press('Enter')
  await expect(publish).toBeEnabled()
})

test('обложка: первый кадр по умолчанию, кадр с ленты, своя картинка', async ({
  page,
  browserName,
}) => {
  skipWithoutWebKitMedia()
  test.setTimeout(120_000)
  await useMockNode(page, DATA)
  const server = await useVideoServer(page)
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await signIn(page)
  await page.goto('/my-videos')
  await page.getByRole('button', { name: 'Загрузить', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Загрузка видео или звука' })
    .locator('input[type="file"]')
    .setInputFiles('e2e/fixtures/test-video.mp4')
  // Файл выбран — окно называется по ролику.
  const dialog = page.getByRole('dialog', { name: 'test-video' })

  // Первый кадр снят прямо в окне, сервер получит его после загрузки.
  const cover = dialog.getByRole('img', { name: 'Обложка' })
  await expect(cover).toHaveAttribute('src', /^blob:/, { timeout: 15_000 })
  await expect(dialog.getByText('Первый кадр')).toBeVisible()
  await expect(dialog.getByText('Сохранится, когда видео загрузится')).toBeVisible()
  // Лента кадров под превью.
  await expect(dialog.locator('img[src^="blob:"]')).toHaveCount(9, { timeout: 15_000 })

  await dialog.getByRole('button', { name: 'Как выбрать обложку' }).click()
  await expect(page.getByRole('tooltip')).toContainText('первые секунду-две')

  // Кадр с ленты: во время загрузки, сервер получит только его.
  const firstSrc = await cover.getAttribute('src')
  await pickFrame(page, 15)
  await expect(dialog.getByText('Кадр 0:15')).toBeVisible()
  await expect(cover).not.toHaveAttribute('src', firstSrc!)

  server.release()
  await expect(dialog.getByText('Обложка сохранена')).toBeVisible({ timeout: 20_000 })
  expect(server.covers).toHaveLength(1)
  expectJpegCover(server.covers[0], browserName)

  // Своя картинка после загрузки уходит сразу.
  await dialog
    .locator('input[type="file"][accept^="image"]')
    .setInputFiles('e2e/fixtures/test-video.jpg')
  await expect(dialog.getByText('Своя картинка')).toBeVisible()
  await expect.poll(() => server.covers.length).toBe(2)
  await expect(dialog.getByText('Обложка сохранена')).toBeVisible()
  expectJpegCover(server.covers[1], browserName)
})

test('в списке «Медиастудии» — выбранная обложка, а не миниатюра, которую сервер сделал сам и удалил', async ({
  page,
}) => {
  skipWithoutWebKitMedia()
  test.setTimeout(120_000)
  await useMockNode(page, DATA)
  const server = await useVideoServer(page, { coverDelayMs: 1_500 })
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await signIn(page)
  await page.goto('/my-videos')
  await page.getByRole('button', { name: 'Загрузить', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Загрузка видео или звука' })
    .locator('input[type="file"]')
    .setInputFiles('e2e/fixtures/test-video.mp4')
  const dialog = page.getByRole('dialog', { name: 'test-video' })
  await expect(dialog.getByRole('img', { name: 'Обложка' })).toHaveAttribute('src', /^blob:/, {
    timeout: 15_000,
  })

  // Ролик загружен, обложка уходит следом: список ждёт её, а не показывает
  // миниатюру сервера, которую тот через секунду удалит.
  server.release()
  await expect(dialog.getByText('Обложка сохранена')).toBeVisible({ timeout: 20_000 })
  const thumbs = page.locator(`img[src^="https://${HOST}/static/thumbnails/"]`)
  await expect(thumbs).toHaveCount(1, { timeout: 15_000 })
  await expect(thumbs).toHaveAttribute('src', `https://${HOST}/static/thumbnails/cover-1.jpg`)
})

test('обложка в окне поста: «Изменить обложку», публикация ждёт её', async ({
  page,
  browserName,
}) => {
  skipWithoutWebKitMedia()
  test.setTimeout(120_000)
  await useMockNode(page, DATA)
  const server = await useVideoServer(page)
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await signIn(page)
  await page.getByRole('button', { name: 'Создать пост' }).first().click()
  const composer = page.getByRole('dialog', { name: 'Новый пост' })
  await composer
    .locator('input[type="file"][accept^="video"]')
    .setInputFiles('e2e/fixtures/test-video.mp4')

  await expect(composer.getByText('Первый кадр')).toBeVisible({ timeout: 15_000 })
  await composer.getByRole('button', { name: 'Изменить обложку' }).click()
  const picker = page.getByRole('dialog', { name: 'Обложка' })
  await expect(picker).toBeVisible()
  await pickFrame(page, 20)
  await expect(picker.getByText('Кадр 0:20')).toBeVisible()
  await picker.getByRole('button', { name: 'Готово' }).click()
  await expect(picker).toBeHidden()
  await expect(composer.getByText('Кадр 0:20')).toBeVisible()

  server.release()
  await expect(composer.getByText('Видео PeerTube прикреплено')).toBeVisible({ timeout: 20_000 })
  await expect.poll(() => server.covers.length).toBe(1)
  expectJpegCover(server.covers[0], browserName)
})

test('обложка звука: без своей — та, что сделал сервер; своя картинка уходит после загрузки', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  await useMockNode(page, DATA)
  const server = await useVideoServer(page, { audio: true })
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await signIn(page)
  await page.goto('/my-videos')
  await expect(page.getByRole('heading', { name: 'Медиастудия', level: 1 })).toBeVisible({
    timeout: 30_000,
  })
  await page.getByRole('button', { name: 'Загрузить', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Загрузка видео или звука' })
    .locator('input[type="file"]')
    .setInputFiles('e2e/fixtures/test-audio.mp3')
  const dialog = page.getByRole('dialog', { name: 'test-audio' })

  // Кадров у звука нет: ни ленты, ни ползунка — только своя картинка.
  await expect(dialog.getByText('Без своей картинки обложку сделает видеосервер')).toBeVisible()
  await expect(dialog.getByTestId('video-cover-range')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Как выбрать обложку' }).click()
  await expect(page.getByRole('tooltip')).toContainText('обложку альбома')
  await dialog.getByText('Название', { exact: true }).click()

  server.release()
  // Загружено — видна обложка, которую сделал сервер.
  const cover = dialog.getByRole('img', { name: 'Обложка' })
  await expect(cover).toHaveAttribute('src', SERVER_COVER, { timeout: 20_000 })
  await expect(dialog.getByText('От видеосервера')).toBeVisible()
  await expect(dialog.getByText('Аудио загружено')).toBeVisible()
  expect(server.covers).toHaveLength(0)

  await dialog
    .locator('input[type="file"][accept^="image"]')
    .setInputFiles('e2e/fixtures/test-video.jpg')
  await expect(dialog.getByText('Своя картинка')).toBeVisible()
  await expect.poll(() => server.covers.length).toBe(1)
  await expect(dialog.getByText('Обложка сохранена')).toBeVisible()
  expectJpegCover(server.covers[0], browserName)
  await expect(cover).toHaveAttribute('src', /^blob:/)

  // Пост к звуку пишут в этом же окне.
  await expect(dialog.getByLabel('Описание')).toBeVisible()
  await dialog.getByLabel('Добавьте теги…').fill('музыка')
  await dialog.getByLabel('Добавьте теги…').press('Enter')
  await expect(dialog.getByRole('button', { name: 'Опубликовать' })).toBeEnabled()
})

test('видеотека: ролики из постов на любом сервере, пост открывается в окне', async ({ page }) => {
  test.setTimeout(120_000)
  // Старый ролик лежит не на сервере загрузки, а на другом: его видно по постам.
  const OLD_HOST = 'old.e2e.test'
  const pointer = `peertube://${OLD_HOST}/0a1b2c3d-1111-4222-8333-444455556666`
  const data: MockNodeData = {
    profiles: [ALICE],
    posts: [
      {
        txid: 'a'.repeat(64),
        address: ALICE.address,
        type: 'video',
        url: pointer,
        caption: 'Меш-сети, часть 2',
        message: 'Продолжение про меш-сети',
      },
      {
        txid: 'b'.repeat(64),
        address: ALICE.address,
        type: 'video',
        url: pointer,
        caption: 'Меш-сети, часть 1',
        message: 'Первый пост про меш-сети',
      },
    ],
    comments: [],
  }
  await useMockNode(page, data)
  await useVideoServer(page)
  await page.route(/\.pocketnet\.app:8899\/peertube\/videos/, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({
          headers: CORS,
          json: {
            result: 'success',
            data: { [pointer]: { id: 5, name: 'Меш-сети', duration: 610, state: { id: 1 } } },
          },
        })
  )
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await signIn(page)
  // Видеотека — посты своего аккаунта: нода отдаёт ленту только этого автора.
  const me = await page.evaluate(() => {
    const app = (
      document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: { globalProperties: { $pinia: { _s: Map<string, { getUserAddress: string }> } } }
        }
      }
    ).__vue_app__
    return app.config.globalProperties.$pinia._s.get('auth')!.getUserAddress
  })
  for (const post of data.posts) post.address = me
  data.profiles.push({ address: me, name: ALICE.name })
  await page.goto('/my-videos')

  const card = page.getByRole('listitem').filter({ hasText: 'Меш-сети' })
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card).toContainText('В посте')
  await expect(card).toContainText('10:10')
  // «Обновить» — иконка рядом с «Загрузить видео»; заголовка раздела больше нет.
  await expect(page.getByRole('button', { name: 'Обновить' })).toBeVisible()
  await expect(page.getByText('На видеосервере')).toHaveCount(0)

  await card.getByRole('button', { name: 'Посты: 2' }).click()
  const menu = page.getByRole('menu')
  await expect(menu.getByRole('menuitem')).toHaveCount(2)
  await menu.getByRole('menuitem', { name: /часть 1/ }).click()
  await expect(page.getByText('Первый пост про меш-сети')).toBeVisible({ timeout: 20_000 })
})

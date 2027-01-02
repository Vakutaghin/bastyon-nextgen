import { test, expect, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { useChapters, ME, ALICE } from './support/mock-album'
import { useMockPeerTube, VIDEO_URL, PEERTUBE_HOST, VIDEO_ID } from './support/mock-peertube'
import { patchStore } from './support/orbit-store'

const entry = '/src/designs/orbit/feed.html#'
const playlist = '8'.repeat(64)
const txid = '7'.repeat(64)
const file = `https://${PEERTUBE_HOST}/static/streaming-playlists/hls/${VIDEO_ID}/test-video-240-fragmented.mp4`
const trigger = (page: Page) => page.getByTestId('offline-download').first()
const card = (page: Page) => page.getByTestId('offline-card')
const player = (page: Page) => page.getByTestId('offline-player')
const done = { timeout: 60000 }

async function open(page: Page, audio = false) {
  await useMockNode(page, {
    profiles: [ME, ALICE],
    posts: [
      {
        txid,
        address: ALICE.address,
        type: audio ? 'audio' : 'video',
        caption: audio ? 'Звуки леса' : 'Тропа в горах',
        message: 'В пути\n0:00 Старт\n0:10 Привал',
        url: VIDEO_URL,
      },
    ],
    collections: [
      {
        txid: playlist,
        address: ALICE.address,
        contentIds: [txid],
        caption: 'В поход',
        contentTypes: 201,
      },
    ],
    comments: [],
  })
  const media = await useMockPeerTube(page, {
    hls: true,
    audioOnly: audio,
    captions: audio
      ? []
      : [
          {
            language: 'ru',
            label: 'Русский',
            vtt: 'WEBVTT\n\n00:00:00.000 --> 00:00:30.000\nВ пути\n',
          },
        ],
  })
  await useChapters(page)
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
  await page.goto(entry + '/post/' + txid)
  await expect(trigger(page)).toBeVisible({ timeout: 30000 })
  return media
}

async function login(page: Page) {
  await patchStore(page, 'auth', {
    address: ME.address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: { ...ME, id: 5 },
  })
}

test('размер в подсказке и загрузка одним нажатием под роликом', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Временный профиль WebKit не открывает OPFS')
  test.setTimeout(90000)
  await open(page)
  const direct = page.getByTestId('video-download-240')
  await expect(direct).toHaveAttribute('title', /240p.*202/)
  await login(page)
  await direct.click()
  await expect(trigger(page)).toHaveAttribute('data-status', 'done', done)
  await expect(direct).toHaveCount(0)
})

async function start(page: Page) {
  await login(page)
  await trigger(page).click()
  await page.getByTestId('offline-quality-240').click({ timeout: 20000 })
}
async function list(page: Page, kind = 'video') {
  await page.getByTestId('header-downloads').click()
  await page.getByTestId('header-downloads-all').click()
  await expect(page).toHaveURL(new RegExp('#/' + kind + '/downloads$'))
  await expect(card(page)).toBeVisible()
}

test('Гостю доступен вход, без файлового хранилища есть объяснение', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'storage', { value: undefined, configurable: true })
  )
  await open(page)
  await trigger(page).click()
  await expect(page.getByRole('dialog', { name: 'Войти' })).toBeVisible()
  await page.keyboard.press('Escape')
  await login(page)
  await trigger(page).click()
  await expect(page.getByText(/Здесь скачивать нельзя/).first()).toBeVisible()
  await page.goto(entry + '/audio/downloads')
  await expect(page.getByTestId('offline-downloads')).toContainText('Здесь скачивать нельзя')
  await expect(page.getByTestId('offline-settings')).toHaveCount(0)
})

test.describe('Файлы на диске браузера', () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== 'chromium', 'Временный профиль WebKit не открывает OPFS')
  })
  test('Выбор качества, пауза, продолжение, проигрывание и перемотка без сети, удаление', async ({
    page,
  }) => {
    const media = await open(page)
    let release!: () => void
    const waiting = new Promise<void>((resolve) => (release = resolve))
    await page.route(file, async (route) => {
      await waiting
      await route.fallback().catch(() => {})
    })
    await start(page)
    await list(page)
    await expect(card(page)).toHaveAttribute('data-status', 'downloading')
    await expect(card(page).getByRole('progressbar')).toBeVisible()
    await card(page).getByRole('button', { name: 'Приостановить' }).click()
    await expect(card(page)).toHaveAttribute('data-status', 'paused')
    release()
    await card(page).getByRole('button', { name: 'Продолжить' }).click()
    await expect(card(page)).toHaveAttribute('data-status', 'done', done)
    const before = media.requests.hls
    await page.context().setOffline(true)
    await expect(page.getByTestId('offline-banner')).toBeVisible()
    await card(page)
      .getByRole('button', { name: /Воспроизвести/ })
      .click()
    const video = player(page).locator('video')
    await expect(player(page)).toContainText('Привал')
    await expect(player(page).getByText('Открыть пост')).toHaveCount(0)
    await expect(video.locator('track')).toHaveAttribute('src', /^blob:/)
    await expect
      .poll(() => video.evaluate((el: HTMLVideoElement) => el.currentSrc))
      .toMatch(/^blob:/)
    await expect
      .poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime))
      .toBeGreaterThan(0.2)
    await video.evaluate((el: HTMLVideoElement) => {
      el.currentTime = 20
    })
    await expect
      .poll(() => video.evaluate((el: HTMLVideoElement) => !el.seeking && el.currentTime >= 19.5))
      .toBe(true)
    expect(media.requests.hls).toBe(before)
    await page.keyboard.press('Escape')
    await expect(player(page)).toHaveCount(0)
    await card(page).getByTestId('offline-remove').click()
    await expect(page.getByTestId('offline-downloads')).toContainText('Скачанных роликов нет')
    await expect(page.getByTestId('header-downloads')).toHaveCount(0)
  })
  test('Аудио без выбора качества, сохранение файла, вкладка из шапки без сети и выход в пост', async ({
    page,
  }) => {
    await open(page, true)
    await login(page)
    await trigger(page).click()
    await expect(trigger(page)).toHaveAttribute('data-status', 'done', done)
    await expect(page.getByTestId('offline-quality-sheet')).toHaveCount(0)
    await page.getByTestId('header-downloads').click()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('header-download-save').click(),
    ])
    expect(download.suggestedFilename()).toBe('Звуки леса.m4a')
    expect(await download.failure()).toBeNull()
    await page.context().setOffline(true)
    await page.getByTestId('header-downloads-all').click()
    await expect(page).toHaveURL(/#\/audio\/downloads$/)
    await card(page)
      .getByRole('button', { name: /Воспроизвести/ })
      .click()
    await expect
      .poll(() =>
        player(page)
          .locator('video')
          .evaluate((el: HTMLVideoElement) => el.currentTime)
      )
      .toBeGreaterThan(0.2)
    await page.context().setOffline(false)
    await page.getByRole('button', { name: 'Открыть пост' }).click()
    await expect(page).toHaveURL(new RegExp('#/post/' + txid + '$'))
    await trigger(page).click()
    await page.getByRole('menuitem', { name: /Открыть.*Скачанное/ }).click()
    await page.getByTestId('offline-remove-all').click()
    await page.keyboard.press('Escape')
    await expect(card(page)).toBeVisible()
    await page.getByTestId('offline-remove-all').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Удалить всё' }).click()
    await expect(card(page)).toHaveCount(0)
  })
  test('Плейлист, настройки и вход из коллекций на узком экране, смена аккаунта', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 780 })
    await open(page)
    await page.goto(entry + '/collection/' + playlist)
    const all = page.getByTestId('offline-download-all')
    await all.click()
    await expect(page.getByRole('dialog', { name: 'Войти' })).toBeVisible()
    await page.keyboard.press('Escape')
    await login(page)
    await all.click()
    await expect(page.getByRole('dialog', { name: 'Качество для 1 ролика' })).toBeVisible()
    await page.getByRole('switch', { name: 'Запомнить' }).click()
    await page.getByTestId('offline-quality-240').click()
    await expect(all).toHaveText('Всё скачано', done)
    await page.goto(entry + '/collections')
    await page.getByTestId('shelf-builtin-downloads').click()
    await expect(card(page)).toContainText('Тропа в горах')
    await expect(page.getByRole('link', { name: 'Скачанное', exact: true })).toBeInViewport({
      ratio: 0.99,
    })
    await page.getByTestId('offline-settings').click()
    await expect(page.getByRole('button', { name: '240p' })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Спрашивать' }).click()
    await page.keyboard.press('Escape')
    await page.getByTestId('header-downloads').click()
    await page.getByTestId('header-download-play').click()
    await expect(player(page)).toBeVisible()
    await patchStore(page, 'auth', {
      address: ALICE.address,
      userProfile: { ...ALICE, id: 4 },
      accountEpoch: 1,
    })
    await expect(player(page)).toHaveCount(0)
    await expect(page.getByTestId('header-downloads')).toHaveCount(0)
    await page.goto(entry + '/video/downloads')
    await expect(page.getByTestId('offline-downloads')).toContainText('Скачанных роликов нет')
    await login(page)
    await expect(card(page)).toContainText('Тропа в горах')
  })
  test('Ошибка, повтор, управление из шапки и отмена', async ({ page }) => {
    await open(page)
    await page.route(file, (route) => route.fulfill({ status: 404, body: '' }))
    await start(page)
    await list(page)
    await expect(card(page)).toHaveAttribute('data-status', 'failed', { timeout: 30000 })
    await expect(card(page)).toContainText('файла нет на серверах')
    await page.route(file, () => {})
    await card(page).getByRole('button', { name: 'Повторить' }).click()
    await expect(card(page)).toHaveAttribute('data-status', 'downloading')
    await page.getByTestId('header-downloads').click()
    const row = page.getByTestId('header-download')
    await row.getByRole('button', { name: 'Приостановить' }).click()
    await expect(row).toHaveAttribute('data-status', 'paused')
    await row.getByRole('button', { name: 'Отменить загрузку' }).click()
    await expect(row).toHaveCount(0)
    await expect(card(page)).toHaveCount(0)
  })
  test('Заданное качество, поиск, возврат к скачанному и перезагрузка', async ({ page }) => {
    await open(page)
    await login(page)
    await page.goto(entry + '/video/downloads')
    await page.getByTestId('offline-settings').click()
    await page.getByRole('button', { name: '240p' }).click()
    await page.keyboard.press('Escape')
    await page.goto(entry + '/')
    await trigger(page).click()
    await expect(trigger(page)).toHaveAttribute('data-status', 'done', done)
    await expect(page.getByTestId('offline-quality-sheet')).toHaveCount(0)
    await page.context().setOffline(true)
    await page.getByTestId('offline-banner').getByRole('link').click()
    await expect(card(page)).toContainText('Тропа в горах')
    await page.context().setOffline(false)
    const search = page.getByTestId('video-search')
    await search.fill('Тропа')
    await search.press('Enter')
    await expect(page.getByTestId('video-card')).toHaveCount(1)
    await expect(card(page)).toHaveCount(0)
    await search.press('Escape')
    await expect(card(page)).toHaveCount(1)
    await page.reload()
    await expect(page.locator('#app > *').first()).toBeAttached({ timeout: 30000 })
    await expect(card(page)).toHaveCount(0)
    await login(page)
    await expect(card(page)).toHaveAttribute('data-status', 'done', done)
  })
  test('Из ленты без сети к единственной аудиозаписи', async ({ page }) => {
    await open(page, true)
    await login(page)
    await trigger(page).click()
    await expect(trigger(page)).toHaveAttribute('data-status', 'done', done)
    await page.goto(entry + '/')
    // У поста и ленты одинаковая кнопка загрузки. Дожидаемся именно ленты до отключения сети.
    await expect(
      page.getByRole('main').getByRole('link', { name: 'Открыть пост', exact: true }).first()
    ).toBeVisible()
    await expect(trigger(page)).toHaveAttribute('data-status', 'done')
    await page.context().setOffline(true)
    await page.getByTestId('offline-banner').getByRole('link').click()
    await expect(page).toHaveURL(/#\/audio\/downloads$/)
    await expect(card(page)).toHaveCount(1)
  })
})

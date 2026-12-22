import { expect, test, type Page } from '@playwright/test'
import { designs, goTo, prepareDesign, signInTestUser, type Design } from './support/designs'
import { ALICE, ME, part, useChapters } from './support/mock-album'
import { useMockPeerTube, VIDEO_URL } from './support/mock-peertube'
import { installTauriMock, REPORT } from './support/mock-ipfs'
import { useVideoServer } from './support/mock-video-server'
import { useStudioServer } from './support/mock-studio'
import { patchStore } from './support/orbit-store'
import { skipWithoutWebKitMedia } from './support/webkit-media'

const album = 'c'.repeat(64)
const tracks = ['Прибой', 'Ручей'].map((caption, i) => ({
  address: ME.address,
  txid: String(i + 1).repeat(64),
  caption,
  type: 'audio',
  url: part(i + 1),
  message: '',
}))
const data = {
  profiles: [ME, ALICE],
  comments: [],
  posts: [
    ...tracks,
    {
      address: ALICE.address,
      txid: 'a'.repeat(64),
      type: 'video',
      caption: 'Прогулка',
      url: VIDEO_URL,
      message: '',
    },
  ],
  collections: [
    {
      address: ME.address,
      txid: album,
      caption: 'Звуки природы',
      contentIds: tracks.map((t) => t.txid),
    },
  ],
}
async function start(page: Page, design: Design) {
  const client = await prepareDesign(page, design, data)
  await useMockPeerTube(page)
  await useChapters(page)
  await client.visit('/video')
  await expect(page.getByTestId('video-card')).toContainText('Прогулка', { timeout: 30000 })
  return client
}
for (const design of designs) {
  test.describe(design + ' - публикации и медиатека', () => {
    test.setTimeout(120000)
    test('Видео, аудио, старая ссылка на альбом, очередь и возврат', async ({ page }) => {
      skipWithoutWebKitMedia()
      await page.setViewportSize({ width: 390, height: 850 })
      const { fits } = await start(page, design)
      await page.getByRole('button', { name: 'Постами', exact: true }).click()
      await expect(page.getByTestId('media-post-list')).toContainText('Прогулка')
      await goTo(page, '/audio')
      await expect(page.getByTestId('track-row')).toHaveCount(2)
      await goTo(page, '/collection?c=' + album)
      await expect(page).toHaveURL(new RegExp('/collection/' + album + '$'))
      await expect(page.getByTestId('track-row')).toHaveCount(2)
      await page.getByTestId('play-all').click()
      const mini = page.getByTestId('mini-player')
      await expect(mini).toContainText('Прибой')
      await mini.getByRole('button', { name: 'Следующий', exact: true }).click()
      await expect(mini).toContainText('Ручей')
      await mini.getByRole('button', { name: 'Очередь' }).click()
      await expect(page.getByTestId('mini-player-queue')).toContainText('Прибой')
      await page.goBack()
      await expect(page).toHaveURL(/\/audio$/)
      await expect(mini).toBeVisible()
      await fits()
    })
    test('Личный список, фильтр видимости и возврат к коллекциям', async ({ page }) => {
      const { fits } = await start(page, design)
      await signInTestUser(page)
      await goTo(page, '/collections')
      const rows = page.getByTestId('shelf-row')
      await expect(rows.filter({ hasText: 'Звуки природы' })).toBeVisible({ timeout: 15000 })
      const items = Object.fromEntries(
        tracks.map(({ txid }, i) => [txid, { on: true, t: i + 1, o: i + 1 }])
      )
      await patchStore(page, 'media-library', {
        doc: { v: 1, lists: { 'p:river': { kind: 'audio', name: 'Личное', t: 1, items } } },
      })
      await page.getByTestId('shelf-visibility-private').click()
      await expect(rows).toHaveCount(1)
      await rows.getByText('Личное', { exact: true }).click()
      await expect(page).toHaveURL(/\/library\//)
      await expect(page.getByTestId('track-row')).toHaveCount(2)
      await page.goBack()
      await expect(rows.filter({ hasText: 'Личное' })).toBeVisible()
      await fits()
    })
    test('Редактор восстанавливает текст и опрос после возврата', async ({ page }) => {
      const { fits } = await start(page, design)
      await signInTestUser(page)
      await goTo(page, '/compose')
      const body = page.locator('textarea:visible').first()
      await body.fill('Идеи для путешествий')
      await page.getByRole('button', { name: 'Опрос', exact: true }).click()
      const question = page.getByPlaceholder('Вопрос опроса')
      await question.fill('Куда поедем?')
      await page.getByPlaceholder('Вариант 1').fill('К морю')
      await page.getByPlaceholder('Вариант 2').fill('В горы')
      await page.goBack()
      await expect(page).toHaveURL(/\/video$/)
      await goTo(page, '/compose')
      await expect(body).toHaveValue('Идеи для путешествий')
      await expect(question).toHaveValue('Куда поедем?')
      await expect(page.getByPlaceholder('Вариант 2')).toHaveValue('В горы')
      await fits()
    })
    test('Очередь сохраняет файл после отказа сервера, закрытия панели и ухода из студии', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 850 })
      await useStudioServer(page)
      const { fits } = await start(page, design)
      await signInTestUser(page)
      await goTo(page, '/my-videos')
      await expect(page.getByRole('listitem').filter({ hasText: 'Закат на море' })).toBeVisible({
        timeout: 20000,
      })
      const server = await useVideoServer(page, { audio: true })
      await page.route(
        '**/video.e2e.test/api/v1/users/me',
        (r) => r.fulfill({ json: { videoChannels: [] } }),
        { times: 1 }
      )
      await page.getByRole('main').getByRole('button', { name: 'Загрузить', exact: true }).click()
      const dialog = page.getByRole('dialog')
      await dialog.locator('input[accept*="audio"]').setInputFiles('e2e/fixtures/test-audio.mp3')
      const retry = dialog.getByRole('button', { name: 'Повторить' })
      await expect(retry).toBeVisible({ timeout: 15000 })
      const title = dialog.getByRole('textbox', { name: 'Название', exact: true })
      await title.fill('Шум леса')
      await page.keyboard.press('Escape')
      const queue = page.getByRole(design === 'Classic' ? 'region' : 'complementary', {
        name: 'Загрузки',
        exact: true,
      })
      await expect(queue).toContainText('Шум леса')
      await expect(queue).not.toContainText('Загрузки завершены')
      await queue.getByRole('button', { name: 'Закрыть', exact: true }).click()
      const reopen = page.getByRole('button', { name: 'Загрузки (1)' })
      await expect(reopen).toBeVisible()
      await fits()
      await page.goBack()
      await expect(page).toHaveURL(/\/video$/)
      await goTo(page, '/my-videos')
      await reopen.click()
      await queue.getByText('Шум леса').click()
      await expect(title).toHaveValue('Шум леса')
      await retry.click()
      server.release()
      await dialog.getByRole('button', { name: 'Сохранить без поста' }).click({ timeout: 20000 })
      await expect(queue).toContainText('Загрузки завершены')
      await fits()
    })
    test('Медиастудия ищет в описании, файлы восстанавливаются после ошибки IPFS', async ({
      page,
    }) => {
      await useStudioServer(page)
      const { fits } = await start(page, design)
      await signInTestUser(page)
      await goTo(page, '/my-videos')
      const clip = page.getByRole('listitem').filter({ hasText: 'Закат на море' })
      await expect(clip).toBeVisible({ timeout: 20000 })
      await page.getByPlaceholder('Поиск по названию и описанию').fill('пирса')
      await expect(page.getByText('Голосовая заметка')).toHaveCount(0)
      await expect(clip).toBeVisible()
      let attempts = 0
      await installTauriMock(page, [], (cmd) => {
        if (cmd === 'ipfs_shares' && ++attempts === 1) return { error: 'offline' }
      })
      await goTo(page, '/my-files')
      await page.getByRole('alert').getByRole('button', { name: 'Повторить' }).click()
      await expect(page.getByText(REPORT.name, { exact: true })).toBeVisible()
      expect(attempts).toBe(2)
      await fits()
    })
  })
}

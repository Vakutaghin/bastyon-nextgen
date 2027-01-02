import { chooseOption } from './support/choose-option'
import { expect, test, type Page, type Locator } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { ALICE, useChapters } from './support/mock-album'
import { useStudioServer } from './support/mock-studio'
import { useVideoServer } from './support/mock-video-server'
import { patchStore } from './support/orbit-store'
import { skipWithoutWebKitMedia } from './support/webkit-media'
const entry = '/src/designs/orbit/feed.html#/my-videos'
const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const row = (page: Page) => page.getByRole('listitem').filter({ hasText: 'Закат на море' })
async function open(page: Page, posted = false) {
  const posts = posted
    ? ['Первый пост', 'Второй пост'].map((caption, i) => ({
        txid: String(i + 1).repeat(64),
        address: ALICE.address,
        caption,
        message: 'Текст записи ' + i,
        type: 'video' as const,
        url: 'peertube://video.e2e.test/7d1f0c2e-1111-4222-8333-444455556666',
        ago: 60 * (2 - i),
      }))
    : []
  await useMockNode(page, { profiles: [ALICE], posts, comments: [] })
  await useChapters(page)
  const server = await useStudioServer(page)
  await page.route(/\/signatures\/api-signature\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: "export const generateApiSignature=()=>({signature:'test'});export const validateApiSignature=()=>({valid:true})",
    })
  )
  await page.route(/\/features\/posts\/post-sender\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: "export async function sendPost(payload){sessionStorage.setItem('studio-post',JSON.stringify(payload));return 'f'.repeat(64)}",
    })
  )
  await page.goto(entry)
  await expect(page.getByRole('main')).toContainText('Войдите, чтобы загружать', { timeout: 24000 })
  await patchStore(page, 'auth', {
    address: ALICE.address,
    userProfile: ALICE,
    isAuthenticated: true,
    authState: 'authenticated',
    keyPair: {},
  })
  await expect(row(page)).toBeVisible({ timeout: 14000 })
  return server
}
test('Поиск, фильтры, список, создание поста из записи', async ({ page }) => {
  await open(page)
  await button(page, 'Списком').click()
  await expect(button(page, 'Списком')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('searchbox').fill('пирса')
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1)
  await chooseOption(page.getByRole('combobox', { name: 'Какие ролики показать' }), 'posted')
  await button(page, 'Сбросить поиск и фильтр').click()
  await chooseOption(page.getByRole('combobox', { name: 'Порядок', exact: true }), 'views')
  await expect(page.getByRole('main').getByRole('listitem').first()).toContainText('Закат на море')
  await button(row(page), 'Создать пост').click()
  await expect(page.getByTestId('orbit-composer').locator('input').first()).toHaveValue(
    'Закат на море'
  )
})
test('Правка записи, подтверждение закрытия и статистика', async ({ page }) => {
  const server = await open(page)
  await button(page, 'Закат на море').click()
  const details = page.getByRole('dialog', { name: 'Закат на море' })
  const field = details.getByRole('textbox', { name: 'Название' })
  await expect(field).toHaveValue('Закат на море')
  expect(server.stats).toHaveLength(0)
  await field.fill('Тихое море')
  await page.keyboard.press('Escape')
  await button(page, 'Вернуться').click()
  await button(details, 'Сохранить').click()
  await expect(page.getByRole('dialog', { name: 'Тихое море' })).toBeVisible()
  expect(server.texts).toEqual([{ name: 'Тихое море' }])
  await button(page, 'Статистика').last().click()
  const stats = page.getByRole('dialog')
  await expect(stats).toContainText('Россия')
  await stats.getByText('Показать таблицей').first().click()
  await expect(stats.getByRole('table', { name: 'Зрители' }).getByRole('row')).toHaveCount(4)
  await stats.getByRole('button', { name: /Время просмотра/ }).click()
  await expect
    .poll(() => server.stats.some((s) => s.startsWith('timeseries/aggregateWatchTime')))
    .toBe(true)
  await button(stats, '7 дней').click()
  await expect
    .poll(() => server.stats.filter((s) => s.startsWith('overall?startDate=')).length)
    .toBeGreaterThan(1)
})
test('Лимит сервера и удаление с подтверждением', async ({ page }) => {
  await open(page)
  const api = (path: string) => '**/api/peertube/video.e2e.test/api/v1/' + path
  await page.route(api('users/me'), (r) =>
    r.fulfill({ json: { videoChannels: [{ id: 7 }], videoQuotaDaily: 500000000, videoQuota: -1 } })
  )
  await page.route(api('users/me/video-quota-used'), (r) =>
    r.fulfill({ json: { videoQuotaUsedDaily: 120000000, videoQuotaUsed: 1 } })
  )
  await page.route(api('config'), (r) =>
    r.fulfill({
      json: {
        video: { file: { extensions: ['.mp4', '.mp3'] } },
        transcoding: { enabledResolutions: [144, 480] },
      },
    })
  )
  await button(page, 'Лимиты').click()
  const limits = page.getByTestId('upload-limits')
  await expect(limits).toContainText(/Осталось 380\sМБ из 500\sМБ/)
  await expect(limits).toContainText('до 480p')
  await page.keyboard.press('Escape')
  let deleted = 0
  await page.route(api('videos/42'), (route) => {
    expect(route.request().method()).toBe('DELETE')
    deleted++
    return route.fulfill({ status: 204 })
  })
  await button(row(page), 'Ещё').click()
  await page.getByRole('menuitem', { name: 'Удалить' }).click()
  expect(deleted).toBe(0)
  await button(page.getByRole('dialog'), 'Удалить').click()
  await expect(row(page)).toBeHidden()
  expect(deleted).toBe(1)
})
test('Плеер поверх сведений и выбор кадра для обложки', async ({ page }) => {
  skipWithoutWebKitMedia()
  const server = await open(page)
  await button(page, 'Закат на море').click()
  await button(page, 'Смотреть').click()
  const video = page.getByTestId('studio-player').locator('video')
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await expect(video).toHaveCount(0)
  await page.getByRole('slider').press('End')
  await expect(page.getByRole('dialog')).toContainText('Есть несохранённые изменения')
  await button(page, 'Сохранить').click()
  await expect.poll(() => server.covers.length).toBe(1)
})
async function startUpload(page: Page) {
  await open(page)
  const server = await useVideoServer(page, { audio: true })
  await button(page.getByRole('main'), 'Загрузить').click()
  const form = page.getByRole('dialog')
  const chooser = page.waitForEvent('filechooser')
  await button(form, 'Выбрать файл').click()
  await (await chooser).setFiles('e2e/fixtures/test-audio.mp3')
  await expect(form.getByRole('textbox', { name: 'Название' })).toBeVisible()
  return { form, server, queue: page.getByTestId('upload-queue') }
}
test('Очередь переживает переход, настройки поста и отложенная до загрузки публикация', async ({
  page,
}) => {
  const { form, server, queue } = await startUpload(page)
  await form.getByRole('textbox', { name: 'Название' }).fill('Бегущая волна')
  await expect(button(form, 'Опубликовать')).toBeDisabled()
  await form.getByRole('textbox', { name: 'Описание' }).fill('Текст #волна')
  await form.locator('.options').click()
  await chooseOption(form.getByRole('combobox').last(), 'en')
  await button(form, 'Свернуть').click()
  await expect(queue).toContainText('Бегущая волна')
  await page.evaluate(() => {
    location.hash = '#/video'
  })
  await expect(page).toHaveURL(/#\/video$/)
  await button(queue, 'Свернуть').click()
  await button(queue, 'Развернуть').click()
  await queue.getByText('Бегущая волна').click()
  await button(form, 'Опубликовать').click()
  await expect(queue).toContainText('после загрузки')
  expect(await page.evaluate(() => sessionStorage.getItem('studio-post'))).toBeNull()
  server.release()
  await expect(queue).toBeHidden()
  const sent = await page.evaluate(() =>
    JSON.parse(sessionStorage.getItem('studio-post') || 'null')
  )
  expect(sent).toMatchObject({ caption: 'Бегущая волна', tags: ['волна'], language: 'en' })
  expect(sent.url).toMatch(/\/audio$/)
})
test('Отмена передачи и изоляция очереди другого профиля', async ({ page }) => {
  const { form, server, queue } = await startUpload(page)
  await button(form, 'Отменить загрузку').click()
  await expect(button(form, 'Выбрать файл')).toBeVisible()
  await form.locator('input[accept*="audio"]').setInputFiles('e2e/fixtures/test-audio.mp3')
  await button(form, 'Свернуть').click()
  await expect(queue).toBeVisible()
  await patchStore(page, 'auth', { address: 'PTestOther', accountEpoch: 1 })
  await expect(queue).toBeHidden()
  server.release()
  await patchStore(page, 'auth', { address: ALICE.address, accountEpoch: 2 })
  await expect(queue).toContainText('Загрузки завершены', { timeout: 20000 })
  await button(queue, 'Убрать').click()
  await expect(queue).toBeHidden()
})
test('После отказа сервера можно скрыть очередь и повторить без нового выбора файла', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await open(page)
  const server = await useVideoServer(page, { audio: true })
  await page.route(
    '**/video.e2e.test/api/v1/users/me',
    (r) => r.fulfill({ json: { videoChannels: [] } }),
    { times: 1 }
  )
  await button(page.getByRole('main'), 'Загрузить').click()
  const form = page.getByRole('dialog')
  await form.locator('input[accept*="audio"]').setInputFiles('e2e/fixtures/test-audio.mp3')
  await expect(button(form, 'Повторить')).toBeVisible()
  await form.getByRole('textbox', { name: 'Название' }).fill('Звуки леса')
  await page.keyboard.press('Escape')
  const queue = page.getByTestId('upload-queue')
  await button(queue, 'Закрыть').click()
  await page.getByRole('button', { name: /Загрузки \(1\)/ }).click()
  await queue.getByText('Звуки леса').click()
  await button(form, 'Повторить').click()
  server.release()
  await expect(button(form, 'Сохранить без поста')).toBeVisible({ timeout: 16000 })
  await button(form, 'Сохранить без поста').click()
  await expect(queue).toContainText('Звуки леса')
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Загрузить', exact: true })
  ).toBeInViewport()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  ).toBeLessThanOrEqual(1)
})

test('Несколько публикаций одного видео остаются доступны из одной карточки', async ({ page }) => {
  await open(page, true)
  await chooseOption(page.getByRole('combobox', { name: 'Какие ролики показать' }), 'posted')
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1)
  await button(row(page), 'Посты: 2').click()
  await page.getByRole('menuitem', { name: /Первый пост/ }).click()
  await expect(page.getByRole('dialog')).toContainText('Текст записи 0')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(row(page), 'Ещё').click()
  await page.getByRole('menuitem', { name: 'Удалить' }).click()
  await expect(page.getByRole('dialog')).toContainText('видео перестанет играть')
  await button(page, 'Отмена').click()
  await expect(row(page)).toBeVisible()
})

import { chooseOption } from './support/choose-option'
import { test, expect, type Page } from '@playwright/test'
import { patchStore } from './support/orbit-store'
import { useMockNode, type MockNodeData } from './support/mock-node'
import { useChapters, ALICE, ME, part } from './support/mock-album'
import { useMockPeerTube, VIDEO_URL } from './support/mock-peertube'

const entry = '/src/designs/orbit/feed.html#'
const id = (n: number) => n.toString(16).padStart(64, '0')
const address = ME.address
const data: MockNodeData = {
  profiles: [ME, ALICE],
  posts: [
    { address, txid: id(1), type: 'video', message: '', caption: 'Прогулка', url: VIDEO_URL },
    { address, txid: id(2), type: 'audio', message: '', caption: 'Прибой', url: part(2) },
    { address, txid: id(3), type: 'audio', message: '', caption: 'Тишина', url: part(3) },
    { address, txid: id(4), type: 'share', message: 'Летний день' },
    {
      address: ALICE.address,
      txid: id(5),
      type: 'audio',
      message: '',
      caption: 'Только своим',
      url: part(5),
      settings: { f: '1' },
    },
  ],
  comments: [],
  collections: [
    { address, txid: id(11), contentIds: [id(1)], caption: 'Видеоархив', contentTypes: 201 },
    {
      address,
      txid: id(12),
      contentIds: [id(2), id(3), id(5)],
      caption: 'Звуки природы',
      description: 'Две записи',
    },
    { address, txid: id(13), contentIds: [id(4), id(99)], caption: 'Дневник' },
  ],
}
async function open(page: Page, path = '/collections', signed = true, fixture = data) {
  await useMockNode(page, fixture)
  await useMockPeerTube(page)
  await useChapters(page)
  await page.route(/\/blockchain\/core\/actions\/collection-action\.ts(\?.*)?$/, (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `
 export class CollectionDraftInvalid extends Error {}
 export async function sendCollection(draft){ window.drafts=[...(window.drafts||[]), draft]; return {txid:'f'.repeat(64)} }
 export async function deleteCollection(){return 'd'.repeat(64)}
 `,
    })
  )
  await page.goto(entry + path)
  await expect(page.locator('#app > *').first()).toBeAttached({ timeout: 30000 })
  if (signed)
    await patchStore(page, 'auth', {
      address,
      isAuthenticated: true,
      authState: 'authenticated',
      userProfile: { ...ME, id: 5 },
    })
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const row = (page: Page, text: string) => page.getByTestId('shelf-row').filter({ hasText: text })
const fits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
test('Старая ссылка, гость, ограничение доступа и источник очереди', async ({ page }) => {
  await open(page, '/collection?c=' + id(12), false)
  await expect(page).toHaveURL(new RegExp('#/collection/' + id(12) + '$'))
  await expect(page.getByTestId('track-row')).toHaveCount(2)
  await expect(button(page, 'Изменить')).toHaveCount(0)
  await page.getByTestId('play-all').click()
  const mini = page.getByTestId('mini-player')
  await expect(mini).toContainText('Прибой')
  await mini.getByRole('button', { name: 'Очередь' }).click()
  await expect(page.getByTestId('mini-player-queue').getByRole('listitem')).toHaveCount(2)
  await expect(page.getByTestId('mini-player-source')).toHaveText('Звуки природы')
})
test('Фильтры, поиск и переход из раздела аудио', async ({ page }) => {
  await open(page, '/audio/playlists')
  await expect(page.getByTestId('shelf-row')).toHaveCount(1)
  await page.getByTestId('shelf-link').click()
  await expect(page.getByTestId('shelf-row')).toHaveCount(3)
  await page.getByTestId('shelf-filter-video').click()
  await expect(page.getByTestId('shelf-row')).toContainText('Видеоархив')
  await page.getByTestId('shelf-filter-all').click()
  await page.getByPlaceholder('Поиск по названию').fill('ПРИРОДЫ')
  await expect(page.getByTestId('shelf-row')).toHaveCount(1)
  await page.getByTestId('shelf-visibility-private').click()
  await expect(page.getByTestId('shelf-empty')).toContainText('Ничего')
  await page.getByTestId('shelf-builtin-later').click()
  await expect(page).toHaveURL(/#\/video\/later$/)
  await expect(page.getByTestId('library-list')).toContainText('Пусто')
})
test('Личный список на телефоне, перестановка, правка, публикация и удаление', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await open(page)
  await expect(row(page, 'Звуки природы')).toBeVisible()
  await fits(page)
  const filter = page.getByRole('combobox', { name: 'Что внутри' })
  await chooseOption(filter, 'audio')
  await expect(page.getByTestId('shelf-row')).toHaveCount(1)
  await page.getByTestId('shelf-create').click()
  await expect(page.getByTestId('list-kind-audio')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('collection-caption').fill('Мои треки')
  const picker = page.getByTestId('list-picker')
  await picker.getByText('Прибой').click()
  await picker.getByText('Тишина').click()
  await button(page, 'Переставить запись 2').press('ArrowUp')
  await expect(page.getByTestId('selected-items').locator('li').first()).toContainText('Тишина')
  await fits(page)
  await page.getByTestId('collection-save').click()
  await expect(page).toHaveURL(/#\/library\/p:/)
  const tracks = page.getByTestId('track-row')
  await expect(tracks.first()).toContainText('Тишина')
  await fits(page)
  await button(page, 'Изменить').click()
  await page.getByTestId('collection-caption').fill('Дорога')
  await page
    .getByTestId('selected-items')
    .locator('li')
    .first()
    .getByRole('button', { name: 'Убрать' })
    .click()
  await page.getByTestId('collection-save').click()
  await expect(tracks).toHaveCount(1)
  await expect(tracks).toContainText('Прибой')
  await page.getByTestId('library-make-public').click()
  await expect(page.getByTestId('collection-caption')).toHaveValue('Дорога')
  await expect(page.getByTestId('list-visibility-private')).toHaveCount(0)
  await button(page, 'Отмена').click()
  await button(page, 'Удалить').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить' }).click()
  await expect(page).toHaveURL(/#\/collections$/)
  await expect(row(page, 'Дорога')).toHaveCount(0)
})
test('Публичный список, правка одного названия и ожидание блока', async ({ page }) => {
  await open(page)
  await row(page, 'Звуки природы').getByRole('link').click()
  await button(page, 'Изменить').click()
  await expect(page.getByTestId('collection-save')).toBeDisabled()
  await expect(page.getByTestId('selected-items')).toContainText('Для подписчиков')
  await page.getByTestId('collection-caption').fill('Вечер')
  await page.getByTestId('collection-save').click()
  await expect(page.getByRole('heading', { name: 'Вечер' })).toBeVisible()
  await expect(page.getByText('Публикуется', { exact: true })).toBeVisible()
  await expect(button(page, 'Изменить')).toHaveCount(0)
  await expect(page.getByTestId('collection-share-to-chat')).toHaveCount(0)
})
test('Создание публичного плейлиста с проверкой размера и содержимого', async ({ page }) => {
  await open(page, '/video/playlists')
  await page.getByTestId('playlists-create').click()
  await page.getByTestId('list-visibility-public').click()
  await page.getByTestId('collection-caption').fill('Сезон')
  await page.getByTestId('list-picker').getByText('Прогулка').click()
  const description = page.getByPlaceholder('О чём эта подборка')
  await description.fill('я'.repeat(1100))
  await expect(page.getByTestId('collection-save')).toBeDisabled()
  await description.fill('Первая часть')
  await page.getByTestId('collection-save').click()
  await expect(page).toHaveURL(/#\/collection\/f{64}$/)
  await expect(page.getByTestId('video-card')).toContainText('Прогулка')
  expect(await page.evaluate(() => Reflect.get(window, 'drafts'))).toMatchObject([
    { caption: 'Сезон', description: 'Первая часть', contentIds: [id(1)], kind: 'video' },
  ])
})
test('Убранные записи видны автору, смена аккаунта закрывает редактор', async ({ page }) => {
  await open(page)
  await row(page, 'Дневник').getByRole('link').click()
  await expect(page.getByTestId('media-post-list')).toContainText('Летний день')
  await expect(button(page, 'Убрать удалённые')).toBeVisible()
  await button(page, 'Изменить').click()
  await expect(page.getByTestId('selected-items')).toContainText('Публикация удалена')
  await patchStore(page, 'auth', { address: ALICE.address, accountEpoch: 2 })
  await expect(page.getByTestId('collection-editor')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/$/)
})

test('Воспроизвести все загружает остаток списка, пропуская недоступные треки', async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 460 })
  const posts = Array.from({ length: 35 }, (_, i) => ({
    address,
    txid: id(i + 100),
    type: 'audio' as const,
    caption: 'Трек ' + i,
    message: '',
    url: part(i + 100),
  }))
  await open(page, '/collections', true, { ...data, posts: [...posts, ...data.posts] })
  await expect(page.getByTestId('shelf-create')).toBeVisible()
  const keys = [...posts.map((p) => p.txid), id(5)]
  const items = Object.fromEntries(keys.map((key, i) => [key, { on: true, t: i + 1, o: i + 1 }]))
  await patchStore(page, 'media-library', {
    doc: { v: 1, lists: { 'p:long': { kind: 'audio', name: 'Длинный список', t: 1, items } } },
  })
  await row(page, 'Длинный список').getByRole('link').click()
  await expect(page.getByTestId('track-row')).toHaveCount(30)
  await page.getByTestId('play-all').click()
  await page.getByTestId('mini-player').getByRole('button', { name: 'Очередь' }).click()
  await expect(page.getByTestId('mini-player-queue').getByRole('listitem')).toHaveCount(35)
})
test('Меню, смена видимости с подтверждением и защита списка до попадания в блок', async ({
  page,
}) => {
  await open(page)
  const item = row(page, 'Видеоархив')
  await item.getByTestId('shelf-row-menu').click()
  await page.getByRole('menuitem', { name: 'Сделать личным' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Сделать личным' }).click()
  await page.getByTestId('shelf-visibility-private').click()
  await item.getByTestId('shelf-row-menu').click()
  await page.getByRole('menuitem', { name: 'Переименовать' }).click()
  await page.getByTestId('shelf-name').fill('Прогулки')
  await page.getByTestId('shelf-name').press('Enter')
  await row(page, 'Прогулки').getByRole('link').click()
  await expect(page).toHaveURL(/#\/library\/p:/)
  const path = page.url()
  await page.getByTestId('library-make-public').click()
  await page.getByTestId('collection-save').click()
  await expect(page).toHaveURL(/#\/collection\/f{64}$/)
  await page.goBack()
  await expect(page).toHaveURL(path)
  await expect(page.getByTestId('library-make-public')).toHaveCount(0)
  await expect(page.getByTestId('video-card')).toHaveCount(1)
})

test('Гость видит приглашение войти, а при переходе к отсутствующей коллекции не остается чужих данных', async ({
  page,
}) => {
  await open(page, '/collections', false)
  await expect(page.getByText(/Войдите, чтобы видеть и собирать/)).toBeVisible()
  await page.goto(entry + '/collection/' + id(12))
  await expect(page.getByTestId('track-row')).toHaveCount(2)
  await page.goto(entry + '/collection/' + id(25))
  await expect(page.getByRole('alert').filter({ hasText: 'Коллекция не найдена' })).toBeVisible()
  await expect(page.getByTestId('track-row')).toHaveCount(0)
})
test('Конфликт с правкой на другом устройстве не затирает личный список', async ({ page }) => {
  await open(page)
  await expect(page.getByTestId('shelf-create')).toBeVisible()
  const replace = async (name: string) =>
    patchStore(page, 'media-library', {
      doc: { v: 1, lists: { 'p:test': { name, kind: 'posts', items: {}, t: 1 } } },
    })
  await replace('Исходное')
  await row(page, 'Исходное').getByRole('link').click()
  await button(page, 'Изменить').click()
  await page.getByTestId('collection-caption').fill('Мое название')
  await replace('Обновленное')
  await page.getByTestId('collection-save').click()
  await expect(page.getByTestId('collection-editor').getByRole('alert')).toBeVisible()
  await button(page, 'Отмена').click()
  await expect(page.getByRole('heading', { name: 'Обновленное' })).toBeVisible()
})

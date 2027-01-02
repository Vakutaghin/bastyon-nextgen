import { chooseOption } from './support/choose-option'
import { test, expect, type Page } from '@playwright/test'
import { useMockNode, type MockNodeData } from './support/mock-node'
import { useMockPeerTube, VIDEO_URL } from './support/mock-peertube'
import { useChapters, ALICE, ME, part } from './support/mock-album'
import { patchStore } from './support/orbit-store'

const entry = '/src/designs/orbit/feed.html#/'
const id = (n: number) => n.toString(16).padStart(64, '0')
const address = ME.address
const video = { address, type: 'video', url: VIDEO_URL, message: '' } as const
const data: MockNodeData = {
  profiles: [ME, ALICE],
  posts: [
    { ...video, txid: id(1), caption: 'Горы', tags: ['trip'], ago: 10 },
    { ...video, txid: id(2), caption: 'Озеро', tags: ['trip'], ago: 20 },
    { ...video, txid: id(3), caption: 'Зима', tags: ['winter'], ago: 30 },
    { ...video, txid: id(4), caption: 'Секрет', settings: { f: '1' }, ago: 40 },
    { ...video, txid: id(5), caption: 'Горы в мае', address: ALICE.address },
    { address, txid: id(6), type: 'audio', url: part(1), caption: 'Мелодия', message: '', ago: 50 },
    {
      address,
      txid: id(7),
      type: 'audio',
      url: part(2),
      caption: 'Шум моря',
      message: '',
      ago: 60,
    },
    { address, txid: id(8), type: 'share', message: 'Дорога' },
  ],
  collections: [
    { address, txid: id(11), contentIds: [id(1)], caption: 'Видеоархив', contentTypes: 201 },
    { address, txid: id(12), contentIds: [id(6), id(7)], caption: 'Звуки природы' },
    { address, txid: id(13), contentIds: [id(8)], caption: 'Дневник' },
  ],
  comments: [],
}

async function open(page: Page, path = ME.name + '?tab=video', fixture = data) {
  await useMockNode(page, fixture)
  await useMockPeerTube(page)
  await useChapters(page)
  await page.goto(entry + path)
  await expect(page.locator('#app > *').first()).toBeAttached({ timeout: 30000 })
}
const tab = (page: Page, name: string) =>
  page.getByTestId('profile-tabs').getByRole('link', { name })
const cards = (page: Page) => page.getByTestId('video-card')
const related = (page: Page) => page.getByTestId('related-media')
const fits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

test('На телефоне вкладки остаются в Orbit, управление скрыто у гостя', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await open(page, address)
  await tab(page, 'Видео').click()
  await expect(tab(page, 'Видео')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByTestId('profile-tabs').locator('[aria-current="page"]')).toHaveCount(1)
  await expect(cards(page)).toHaveCount(3)
  const shelf = page.getByTestId('collection-card')
  await expect(shelf).toContainText('Видеоархив')
  await expect(page.getByTestId('shelf-row-menu')).toHaveCount(0)
  await expect(page.getByTestId('shelf-link')).toHaveCount(0)
  await fits(page)
  await tab(page, 'Аудио').click()
  await expect(shelf).toContainText('Звуки природы')
  await expect(page.getByTestId('track-row')).toHaveCount(2)
  await fits(page)
  await tab(page, 'Коллекции').click()
  await expect(shelf).toContainText('Дневник')
  await expect(page.getByTestId('track-row')).toHaveCount(0)
  await shelf.click()
  await expect(page).toHaveURL(new RegExp('#/collection/' + id(13)))
  await page.goBack()
  await expect(tab(page, 'Коллекции')).toHaveAttribute('aria-current', 'page')
  await page.getByTestId('profile-publications').click()
  await expect(tab(page, 'Публикации')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByTestId('profile-feed')).toBeVisible()
})

test('Поиск у автора, фильтры, очередь и возврат на ту же вкладку по нику', async ({ page }) => {
  await open(page)
  await chooseOption(page.getByTestId('profile-video-tag'), 'trip')
  await page.getByTestId('profile-video-order-old').click()
  await expect(cards(page).first()).toContainText('Озеро')
  const search = page.getByTestId('profile-video-search')
  await search.fill('Горы')
  await search.press('Enter')
  await expect(cards(page)).toHaveCount(1)
  await expect(page.getByTestId('profile-video-tag')).toHaveCount(0)
  await search.fill('')
  await expect(cards(page)).toHaveCount(2)
  await expect(cards(page).first()).toContainText('Озеро')
  const source = page.url()
  await page.getByTestId('play-all').click()
  const queue = page.getByTestId('up-next')
  await expect(queue.getByRole('listitem')).toHaveCount(2)
  await expect(queue.locator('[aria-current]')).toContainText('Озеро')
  await page.getByTestId('up-next-source').click()
  await expect(page).toHaveURL(source)
  await expect(page.getByTestId('profile-video-tag')).toHaveJSProperty('value', 'trip')
  await expect(page.getByTestId('profile-video-order-old')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('queue-return').click()
  await expect(queue).toBeVisible()
})

test('Управление плейлистами своего профиля и запуск аудио', async ({ page }) => {
  await open(page, address + '?tab=audio')
  await expect(page.getByTestId('track-row')).toHaveCount(2)
  await patchStore(page, 'auth', {
    address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: { ...ME, id: 5 },
  })
  await page.getByRole('button', { name: 'Новый плейлист' }).click()
  await expect(page.getByTestId('collection-editor')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('collection-editor')).toBeHidden()
  await page.getByTestId('play-all').click()
  const mini = page.getByTestId('mini-player')
  await expect(mini).toContainText('Мелодия')
  await page.getByTestId('shelf-link').click()
  await expect(page).toHaveURL(/#\/collections$/)
  await mini.getByRole('button', { name: 'Очередь' }).click()
  await page.getByTestId('mini-player-source').click()
  await expect(page).toHaveURL(/\?tab=audio$/)
})

test('Рекомендации из окна, запуск очереди, вставка следующим и возврат к посту', async ({
  page,
}) => {
  await open(page)
  await cards(page).first().locator('.poster').click()
  const section = related(page)
  await expect(section.getByRole('link')).toHaveCount(4)
  await expect(section).not.toContainText('Секрет')
  await expect(section).not.toContainText('Горы')
  await expect(page.getByTestId('orbit-player')).toBeVisible()
  await section.getByTestId('related-play').click()
  const queue = page.getByTestId('up-next')
  await expect(queue.getByRole('listitem')).toHaveCount(4)
  await expect(queue).not.toContainText('Секрет')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(queue.locator('[aria-current]')).toContainText('Озеро')
  await section.getByRole('button', { name: /Горы/ }).click()
  await expect(queue.getByRole('listitem').nth(1)).toContainText('Горы')
  await page.getByTestId('up-next-source').click()
  await expect(page).toHaveURL(new RegExp('#/post/' + id(1) + '$'))
  await page.getByTestId('queue-return').click()
  await expect(queue.locator('[aria-current]')).toContainText('Озеро')
  await section.getByRole('link', { name: /Мелодия/ }).click()
  await expect(page).toHaveURL(new RegExp('#/post/' + id(6) + '$'))
  await expect(section).not.toContainText('Мелодия')
  await expect(section).toContainText('Озеро')
})

test('В новом порядке подгружается следующая страница, в старом показан лимит', async ({
  page,
}) => {
  const posts = Array.from({ length: 21 }, (_, i) => ({
    ...video,
    txid: id(100 + i),
    caption: 'Запись ' + i,
    ago: 30 + i,
  }))
  await open(page, address + '?tab=video&sort=old', { ...data, posts, collections: [] })
  await expect(cards(page)).toHaveCount(20)
  await expect(page.getByTestId('profile-video-capped')).toContainText('20 первых')
  await page.getByTestId('profile-video-order-new').click()
  await expect(cards(page).first()).toContainText('Запись 0')
  await cards(page).last().scrollIntoViewIfNeeded()
  await expect(cards(page)).toHaveCount(21)
})
test('Встроенная публикация и обычный текст без рекомендаций', async ({ page }) => {
  await open(page, 'embed/post/' + id(1))
  await expect(page.locator('.post-card')).toBeVisible()
  await expect(related(page)).toHaveCount(0)
  await page.goto(entry + 'post/' + id(8))
  await expect(page.locator('.post-card')).toContainText('Дорога')
  await expect(related(page)).toHaveCount(0)
})

test('Плейлисты разворачиваются без потери записей, удаленный ролик исчезает из рекомендаций', async ({
  page,
}) => {
  const collections = Array.from({ length: 5 }, (_, i) => ({
    address,
    txid: id(20 + i),
    contentIds: [id(1)],
    caption: 'Серия ' + i,
    contentTypes: 201,
  }))
  await open(page, address + '?tab=video', { ...data, collections })
  const shelf = page.getByTestId('collection-card')
  await expect(shelf).toHaveCount(3)
  await page.getByRole('button', { name: 'Показать все (5)' }).click()
  await expect(shelf).toHaveCount(5)
  await page.getByRole('button', { name: 'Свернуть (5)' }).click()
  await expect(shelf).toHaveCount(3)
  await cards(page).first().locator('.poster').click()
  await expect(related(page)).toContainText('Озеро')
  await page.evaluate((txid) => {
    const app = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: { globalProperties: { $pinia: { _s: Map<string, { deletedIds: Set<string> }> } } }
      }
    }
    app.__vue_app__.config.globalProperties.$pinia._s.get('posts')!.deletedIds.add(txid)
  }, id(2))
  await expect(related(page)).not.toContainText('Озеро')
  await page.keyboard.press('Escape')
  await expect(cards(page)).toHaveCount(2)
})

test('Смена аккаунта до загрузки мини-плеера удаляет предыдущую очередь', async ({ page }) => {
  let release!: () => void
  const pending = new Promise<void>((resolve) => (release = resolve))
  const moduleUrl = /\/mini-player\/orbit-mini-player\.vue(\?.*)?$/
  await page.route(moduleUrl, async (route) => {
    await pending
    await route.continue()
  })
  await open(page)
  await patchStore(page, 'auth', {
    address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: { ...ME, id: 5 },
  })
  const requested = page.waitForRequest(moduleUrl, { timeout: 15000 })
  try {
    await Promise.all([requested, page.getByTestId('play-all').click()])
    await expect(page.getByTestId('up-next')).toBeVisible()
    await patchStore(page, 'auth', { address: ALICE.address, accountEpoch: 2 })
    await expect(page).toHaveURL(/#\/$/)
    await page.locator('aside nav').getByRole('button', { name: 'Видео', exact: true }).click()
    await expect(cards(page).first()).toBeVisible()
    await expect(page.getByTestId('queue-return')).toHaveCount(0)
  } finally {
    release()
  }
})

test('Если коллекции не загрузились, видео остаются доступны и повтор восстанавливает список', async ({
  page,
}) => {
  let fail = true
  await page.route('**/getprofilecollections', (route) => {
    if (!fail || route.request().method() !== 'POST') return route.fallback()
    return route.fulfill({
      status: 500,
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { error: { code: 500, message: 'mock' } },
    })
  })
  await open(page)
  await expect(cards(page)).toHaveCount(3)
  const media = page.getByTestId('profile-media-tab')
  await expect(media.getByRole('alert')).toContainText('Не удалось загрузить коллекции', {
    timeout: 15000,
  })
  fail = false
  await media.getByRole('button', { name: 'Повторить' }).click()
  await expect(media.getByTestId('collection-card')).toContainText('Видеоархив')
  await expect(media.getByRole('alert')).toHaveCount(0)
  const query = page.getByTestId('profile-video-search')
  await query.fill('нет_такого_ролика')
  await query.press('Enter')
  await expect(media).toContainText('Ничего не нашлось')
  await expect(page.getByTestId('play-all')).toHaveCount(0)
  await query.press('Escape')
  await expect(cards(page)).toHaveCount(3)
})

test('Медленная загрузка модуля плеера не сдвигает рекомендации в окне', async ({ page }) => {
  let release!: () => void
  const pending = new Promise<void>((resolve) => (release = resolve))
  await page.route(/\/player\/orbit-player\.vue(\?.*)?$/, async (route) => {
    await pending
    await route.continue()
  })
  await open(page)
  await cards(page).first().locator('.poster').click()
  const section = related(page)
  const position = () => section.evaluate((el) => el.getBoundingClientRect().top)
  let before: number
  try {
    await expect(section).toBeVisible()
    await expect(page.getByTestId('orbit-player')).toHaveCount(0)
    before = await position()
  } finally {
    release()
  }
  await expect(page.getByTestId('orbit-player')).toBeVisible()
  expect(Math.abs((await position()) - before)).toBeLessThan(3)
})

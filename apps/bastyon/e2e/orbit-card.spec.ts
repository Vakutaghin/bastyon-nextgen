import { patchStore } from './support/orbit-store'
import { expect, test, type Page } from '@playwright/test'
import { useMockNode, type MockNodeData } from './support/mock-node'

const entry = '/src/designs/orbit/feed.html#'
const address = 'POrbitFieldNotes11111111111111111'
const txid = 'a'.repeat(64)
const url = '/post/' + txid
const first = 'https://example.org/first'
const second = 'https://example.org/second'
const images = ['https://example.org/sea.png', 'https://example.org/hill.png']
const message = JSON.stringify({
  blocks: [
    { type: 'header', data: { level: 3, text: 'Вид с перевала' } },
    { type: 'paragraph', data: { text: 'Утро в <b>горах</b> и <i>туман</i>.' } },
    { type: 'image', data: { file: { url: images[0] }, caption: 'Рассвет' } },
    {
      type: 'list',
      data: { style: 'ordered', items: [{ content: 'Маршрут', items: ['Подъем'] }] },
    },
    { type: 'quote', data: { text: 'Тихая бухта', caption: 'Из дневника' } },
    { type: 'delimiter', data: {} },
    {
      type: 'table',
      data: {
        withHeadings: true,
        content: [
          ['Высота', 'Склон'],
          ['1560', 'Южный'],
        ],
      },
    },
    { type: 'code', data: { code: '<b>Пример</b> https://example.org/code' } },
    { type: 'image', data: { src: images[1], caption: 'Закат' } },
    { type: 'link', data: { link: first, meta: { title: 'Карта' } } },
  ],
})
async function prepare(page: Page, post: Partial<MockNodeData['posts'][number]> = {}) {
  const previews: string[] = []
  await page.addInitScript(() => localStorage.setItem('bastyon_locale', 'ru'))
  await useMockNode(page, {
    profiles: [{ address, name: 'Студия маршрутов' }],
    posts: [{ address, txid, type: 'article', caption: 'Путевые заметки', message, ...post }],
    comments: [{ id: 'one', postid: txid, address, message: 'Еще один кадр', images }],
    linkPreviews: {
      [first]: { title: 'Карта маршрута', image: images[0] },
      [second]: { title: 'Второй маршрут' },
    },
  })
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().endsWith('/urlPreview'))
      previews.push(req.postDataJSON().url)
  })
  for (const image of images)
    await page.route(image, (route) =>
      route.fulfill({
        path: 'public/img/icon-512.png',
        headers: { 'Access-Control-Allow-Origin': '*' },
      })
    )
  return previews
}

for (const width of [320, 390, 820, 1024, 1440]) {
  test('Чтение статьи и вложенная галерея при ширине ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 })
    const previews = await prepare(page)
    await page.goto(entry + '/')
    await page.getByRole('link', { name: 'Читать статью' }).click()
    const reader = page.getByRole('dialog').first()
    await expect(reader.locator('h3').first()).toHaveText('Вид с перевала')
    await expect(reader.locator('p b')).toHaveText('горах')
    await expect(reader.locator('ol li')).toHaveText(['Маршрут', 'Подъем'])
    await expect(reader.locator('blockquote')).toContainText('Из дневника')
    await expect(reader.locator('table th')).toHaveText(['Высота', 'Склон'])
    await expect(reader.locator('pre code')).toContainText('<b>Пример</b>')
    await expect(reader.getByTestId('link-preview-card')).toContainText('Карта маршрута')
    expect(previews).toEqual([first])
    expect(await reader.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    const photo = reader.getByTestId('article-image').nth(1)
    await photo.click()
    const gallery = page.getByRole('dialog', { name: 'Открыть картинку' })
    await expect(gallery.getByRole('status')).toHaveText('2 / 2')
    await page.keyboard.press('ArrowLeft')
    await expect(gallery.getByRole('status')).toHaveText('1 / 2')
    await page.keyboard.press('Escape')
    await expect(gallery).toHaveCount(0)
    await expect(photo).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(reader).toHaveCount(0)
  })
}

test('Исходные адреса остаются, вторая карточка только по запросу', async ({ page }) => {
  const previews = await prepare(page, {
    type: 'share',
    message: [first, second, first].join(' '),
    url: first,
  })
  await page.goto(entry + url)
  const cards = page.getByTestId('link-preview-card')
  await expect(cards).toHaveCount(1)
  expect(previews).toEqual([first])
  await expect(page.locator('article > p a')).toHaveText([first, second, first])
  await page.getByRole('button', { name: 'Еще ссылки (1)' }).click()
  await expect(cards.last()).toContainText('Второй маршрут')
  await page.getByRole('button', { name: 'Свернуть ссылки' }).click()
  await expect(cards).toHaveCount(1)
  await page.getByRole('button', { name: 'Еще ссылки (1)' }).click()
  await expect(cards).toHaveCount(2)
  expect(previews).toEqual([first, second])
  await cards.first().getByRole('button', { name: 'Открыть картинку' }).click()
  await expect(page.getByRole('button', { name: 'Скачать изображение' })).toBeVisible()
})

test('Закладки разделены по аккаунтам, смена закрывает просмотрщик и возвращает ленту', async ({
  page,
}) => {
  await prepare(page)
  await page.goto(entry + url)
  await expect(page.getByText('Путевые заметки')).toBeVisible()
  const bookmark = page.getByTestId('post-bookmark')
  await expect(bookmark).toHaveCount(0)
  await patchStore(page, 'auth', {
    address: 'PTestReaderA',
    isAuthenticated: true,
    authState: 'authenticated',
  })
  await bookmark.click()
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('article-image').first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await patchStore(page, 'auth', { address: 'PTestReaderB', accountEpoch: 1 })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/$/)
  await expect(bookmark).toHaveAttribute('aria-pressed', 'false')
  await patchStore(page, 'auth', { address: 'PTestReaderA', accountEpoch: 2 })
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true')
})

test('Гость видит итоги. Вход, лимит комментариев, отказ без ключа и повтор', async ({ page }) => {
  await prepare(page, {
    type: 'share',
    message: 'Выбираем маршрут',
    settings: { poll: { title: 'Куда?', list: ['К озеру', 'К реке'] } },
  })
  await page.goto(entry + url)
  await expect(page.getByRole('progressbar', { name: 'К озеру' })).toBeVisible()
  const option = page.getByRole('button', { name: 'К озеру' })
  await expect(option).toHaveCount(0)
  await patchStore(page, 'auth', {
    address: 'PTestReader',
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: { comment_unspent: 0 },
  })
  await expect(option).toBeDisabled()
  await patchStore(page, 'auth', { userProfile: { comment_unspent: 2 } })
  await option.click()
  await expect(page.getByRole('group', { name: 'Опрос' }).getByRole('alert')).toBeVisible()
  await expect(option).toBeEnabled()
})

test('Настройки превью и запрет прямых загрузок применяются к открытой статье', async ({
  page,
}) => {
  await prepare(page)
  await page.goto(entry + url)
  await page.getByText('Закат', { exact: true }).scrollIntoViewIfNeeded()
  await expect(page.getByTestId('link-preview-card')).toBeVisible()
  await patchStore(page, 'appPreferences', { linkPreviews: false })
  await expect(page.getByTestId('link-preview-card')).toHaveCount(0)
  await expect(page.locator('article a[href="' + first + '"]')).toBeVisible()
  await page.getByTestId('article-image').first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await patchStore(page, 'tor', { enabled: true, available: true })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('article img')).toHaveCount(0)
})

test('За закрытой статьей нет запросов превью и картинок', async ({ page }) => {
  const requests: string[] = []
  const previews = await prepare(page, { settings: { f: '1' } })
  page.on('request', (req) => {
    if (images.includes(req.url())) requests.push(req.url())
  })
  await page.goto(entry + url)
  await expect(page.locator('article')).toBeVisible()
  await expect(page.getByText('Вид с перевала')).toHaveCount(0)
  await expect(page.locator('article img, article iframe')).toHaveCount(0)
  expect([...requests, ...previews]).toEqual([])
})

for (const classic of [false, true]) {
  test(
    (classic ? 'Classic' : 'Orbit') + ' скачивает показанный кадр после перелистывания',
    async ({ page }) => {
      await prepare(page, { type: 'share', message: 'Фотографии', images })
      await page.goto(classic ? url : entry + url)
      if (classic) {
        await page
          .getByRole('button', { name: 'Понятно' })
          .click({ timeout: 3000 })
          .catch(() => {})
        await page.getByTestId('post-media').locator('img').first().click({ timeout: 15000 })
      } else {
        await page.getByRole('button', { name: 'Открыть картинку 1 / 2' }).first().click()
      }
      const save = page.getByRole('button', { name: 'Скачать изображение' })
      await expect(save).toBeVisible()
      await page.keyboard.press('ArrowRight')
      await expect(page.locator('.vel-img').first()).toHaveAttribute('src', images[1]!)
      const request = page.waitForRequest(
        (req) => images.includes(req.url()) && ['fetch', 'xhr'].includes(req.resourceType()),
        { timeout: 8000 }
      )
      await save.click()
      expect((await request).url()).toBe(images[1])
    }
  )
}

test('У вошедшего пользователя сохраненный пост доступен из Избранного', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await prepare(page, { type: 'share', message: 'Тропа вдоль реки' })
  await page.goto(entry + '/')
  await expect(page.locator('article')).toContainText('Тропа вдоль реки')
  await patchStore(page, 'auth', {
    address: 'PTestFavorites',
    isAuthenticated: true,
    authState: 'authenticated',
  })
  await page.getByTestId('post-bookmark').click()
  await page.getByRole('button', { name: 'Избранное', exact: true }).first().click()
  await expect(page).toHaveURL(/feedMode=favorites/)
  await expect(page.locator('article')).toContainText('Тропа вдоль реки')
  await expect(page.getByTestId('post-bookmark')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('post-bookmark').click()
  await expect(page.locator('[data-testid=post-bookmark][aria-pressed=true]')).toHaveCount(0)
})

test('Видеоссылка после текста не создает iframe заранее, настройка скрывает его', async ({
  page,
}) => {
  const video = 'https://vimeo.com/123456789'
  const previews = await prepare(page, { type: 'share', message: first + ' ' + video })
  await page.route('https://player.vimeo.com/**', (route) =>
    route.fulfill({ body: '', contentType: 'text/html' })
  )
  await page.goto(entry + url)
  await expect(page.getByTestId('link-preview-card')).toBeVisible()
  const player = page.locator('article iframe')
  await expect(player).toHaveCount(0)
  await page.getByRole('button', { name: 'Еще ссылки (1)' }).click()
  await expect(player).toHaveAttribute('src', 'https://player.vimeo.com/video/123456789')
  await patchStore(page, 'appPreferences', { embeddedVideo: false })
  await expect(player).toHaveCount(0)
  await expect(page.getByRole('link', { name: video })).toHaveAttribute('href', video)
  expect(previews).toEqual([first])
})

for (const classic of [false, true]) {
  test(
    (classic ? 'Classic' : 'Orbit') + ' открывает фото из текста встроенной статьи без обложки',
    async ({ page }) => {
      await prepare(page)
      await page.goto((classic ? '' : entry) + '/embed' + url)
      await page.getByTestId('article-image').last().click({ timeout: 20000 })
      await expect(page.locator('.vel-img').first()).toHaveAttribute('src', images[1]!)
      await expect(page.getByRole('button', { name: 'Скачать изображение' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.locator('.vel-img')).toHaveCount(0)
    }
  )
}

test('Ошибка скачивания видна над кнопками галереи и скрывается при смене кадра', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 500 })
  await prepare(page, { type: 'share', message: 'Фотографии', images })
  await page.route(/\/helpers\/common\/download-media\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: 'export function bastyonImageName(){return "photo"}; export async function downloadMedia(){return "failed"}',
    })
  )
  await page.goto(entry + url)
  await page.getByRole('button', { name: 'Открыть картинку 1 / 2' }).first().click()
  const gallery = page.getByRole('dialog', { name: 'Открыть картинку' })
  const save = gallery.getByRole('button', { name: 'Скачать изображение' })
  await save.click()
  const alert = gallery.getByRole('alert')
  await expect(alert).toBeInViewport({ ratio: 1 })
  await expect(save).toBeInViewport({ ratio: 1 })
  const rect = await alert.boundingBox()
  const action = await save.boundingBox()
  expect(rect!.y + rect!.height).toBeLessThanOrEqual(action!.y)
  await page.keyboard.press('ArrowRight')
  await expect(alert).toHaveCount(0)
})

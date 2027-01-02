import { chooseOption } from './support/choose-option'
import { checkArticleTools, checkMarkdownPaste } from './support/composer-markdown'
import { skipWithoutWebKitMedia } from './support/webkit-media'
import { test, expect, type Page, type Locator } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { patchStore } from './support/orbit-store'
const entry = '/src/designs/orbit/feed.html#/'
const owner = 'POrbitEditor111111111111111111111'
const other = 'POrbitArtist111111111111111111111'
const id = 'a'.repeat(64)
const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const composer = (page: Page) => page.getByTestId('orbit-composer')
const create = (page: Page) => button(page, 'Создать пост').first()
async function setup(page: Page, width = 1440, route = '', tags: string[] = []) {
  await page.setViewportSize({ width, height: 880 })
  await page.addInitScript(() => localStorage.setItem('bastyon_locale', 'ru'))
  await useMockNode(page, {
    profiles: [
      { address: owner, name: 'Автор' },
      { address: other, name: 'OrbitArtist' },
    ],
    posts: [
      { address: owner, txid: id, message: 'Первый маршрут', tags: ['маршрут'], ago: 20 },
      { address: other, txid: 'b'.repeat(64), message: 'Привал у озера', ago: 30 },
    ],
    comments: [],
    linkPreviews: {
      'https://example.org/articles/2026/': {
        title: 'Маршрут'.repeat(16),
        description: 'Путевые заметки '.repeat(16),
      },
    },
    tags,
  })
  await page.route(/\/features\/posts\/post-sender\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
 export async function sendPost(payload){
 window.attempts=(window.attempts||0)+1
 window.sent=payload
 await new Promise(resolve=>setTimeout(resolve,350))
 return 'f'.repeat(64)
 }`,
    })
  )
  await page.goto(entry + route)
  await expect(page.locator('#app > *').first()).toBeAttached()
  await signIn(page)
  return composer(page)
}
async function signIn(page: Page) {
  await patchStore(page, 'auth', {
    address: owner,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: { address: owner, name: 'Автор', reputation: 200 },
  })
}
async function fits(editor: Locator) {
  await expect
    .poll(() => editor.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
}
test('Длинный пост со ссылкой - без горизонтальной прокрутки, подсказка у тегов', async ({
  page,
}) => {
  const editor = await setup(page, 1200)
  await page.setViewportSize({ width: 1200, height: 740 })
  await create(page).click()
  const dialog = page.getByRole('dialog', { name: 'Новый пост' })
  const input = editor.getByPlaceholder(/Добавьте теги/)
  const note = editor.getByText('Добавьте хотя бы один тег', { exact: true })
  await expect(note).toHaveCount(0)
  await editor
    .locator('textarea')
    .fill('https://example.org/articles/2026/\n\n' + 'Заметки о прогулке в горах. '.repeat(30))
  await expect(editor.getByTestId('link-preview-card')).toBeVisible()
  await expect(note).toBeVisible()
  await note.scrollIntoViewIfNeeded()
  await expect(dialog).toHaveCSS('overflow-x', 'hidden')
  await expect(dialog.locator(':scope > div')).toHaveCSS('overflow-x', 'hidden')
  await fits(dialog)
  await fits(dialog.locator(':scope > div'))
  await fits(editor)
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(input).toHaveAccessibleDescription('Добавьте хотя бы один тег')
  await expect(editor.locator('.tags')).toContainText('Добавьте хотя бы один тег')
  await note.click()
  await expect(input).toBeFocused()
  await input.fill('горы')
  await input.press('Enter')
  await expect(note).toHaveCount(0)
  await expect(input).not.toHaveAttribute('aria-invalid', 'true')
  await expect(button(editor, 'Опубликовать')).toBeEnabled()
  await button(editor, 'Удалить тег горы').click()
  await expect(note).toBeVisible()
})

const cloud = Array.from({ length: 40 }, (_, i) => 'метка' + i)

test('В окне поста подсказки тегов открываются над полем и не сдвигают форму', async ({ page }) => {
  const editor = await setup(page, 1100, '', cloud)
  await page.setViewportSize({ width: 1100, height: 620 })
  await create(page).click()
  const field = editor.getByPlaceholder(/Добавьте теги/)
  await expect(field).toBeVisible()
  const before = (await field.boundingBox())!
  await field.click()
  const list = editor.locator('.tags .suggest')
  await expect(list).toBeVisible()
  await expect(list).toHaveAttribute('data-placement', /^top/)
  const box = (await list.boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual(before.y)
  expect((await field.boundingBox())!.y).toBeCloseTo(before.y, 0)
  await expect(list).toBeInViewport({ ratio: 1 })
  for (let i = 0; i < 10; i++) await field.press('ArrowDown')
  await expect(list.getByText('#метка9', { exact: true })).toBeInViewport({ ratio: 1 })
  await field.press('Enter')
  await expect(button(editor, 'Удалить тег метка9')).toBeVisible()
  await expect(field).toBeFocused()
  await list.getByText('#метка8', { exact: true }).click()
  await expect(button(editor, 'Удалить тег метка8')).toBeVisible()
  await field.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(editor).toBeVisible()
})

test('После перезагрузки личный тег идет первым и выбирается одним нажатием', async ({ page }) => {
  const editor = await setup(page, 1100, '', cloud)
  await create(page).click()
  await editor.locator('textarea').fill('Пора вставать')
  const field = editor.getByPlaceholder(/Добавьте теги/)
  await field.fill('Будильник')
  await field.press('Enter')
  await field.press('Escape')
  await button(editor, 'Опубликовать').click()
  await expect(editor).toHaveCount(0)
  expect(await sent(page)).toMatchObject({ tags: ['будильник'] })

  await page.reload()
  await expect(page.locator('#app > *').first()).toBeAttached()
  await signIn(page)
  await create(page).click()
  await field.click()
  const suggestions = editor.getByRole('option')
  await expect(suggestions).toHaveCount(cloud.length + 1)
  await expect(suggestions.first()).toHaveText('#будильник')
  await suggestions.first().click()
  await expect(button(editor, 'Удалить тег будильник')).toBeVisible()
  await expect(suggestions).toHaveCount(cloud.length)
})

test('На телефоне теги меняют сторону при открытии клавиатуры и прокрутке', async ({ page }) => {
  const editor = await setup(page, 390, '', cloud)
  await create(page).click()
  await expect(page).toHaveURL(/#\/compose$/)
  const field = editor.getByPlaceholder(/Добавьте теги/)
  const list = editor.getByRole('listbox')
  await options(editor).click()
  await field.click()
  await expect(list).toHaveAttribute('data-placement', /^bottom/)
  const nav = page.locator('nav[data-screen-edge="bottom"]')
  const first = (await list.boundingBox())!
  expect(first.y + first.height).toBeLessThanOrEqual((await nav.boundingBox())!.y)
  await page.setViewportSize({ width: 390, height: 400 })
  await expect(nav).toBeHidden()
  const move = (top: number) =>
    field.evaluate((el, y) => window.scrollBy(0, el.getBoundingClientRect().top - y), top)
  await move(290)
  await expect(list).toHaveAttribute('data-placement', /^top/)
  await expect(list).toBeInViewport({ ratio: 1 })
  await move(160)
  await expect(list).toHaveAttribute('data-placement', /^bottom/)
  await expect(field).toBeFocused()
  await expect(list).toBeInViewport({ ratio: 1 })
  await expect(list.getByRole('option').first()).toBeInViewport({ ratio: 1 })
  await expect(list.getByRole('option')).toHaveCount(cloud.length)
  await list.getByRole('option').last().click()
  await expect(button(editor, 'Удалить тег метка39')).toBeVisible()
})

test('Черновик, упоминания, теги из категории и опрос', async ({ page }) => {
  const editor = await setup(page)
  await create(page).click()
  await expect(editor).toBeVisible()
  const text = editor.locator('textarea')
  await text.fill('Привет @OrbitA')
  await expect(editor.getByText('OrbitArtist')).toBeVisible()
  await expect(editor.locator('.suggest')).toHaveAttribute('data-placement', /^(top|bottom)/)
  await text.press('Enter')
  await expect(text).toHaveValue('Привет @OrbitArtist ')
  await editor.getByPlaceholder(/Добавьте теги/).fill('поход')
  await button(editor, 'Теги из категории').click()
  await page
    .getByRole('dialog', { name: 'Теги из категории' })
    .locator('button:enabled')
    .nth(1)
    .click()
  await expect(button(editor, 'Удалить тег поход')).toBeVisible()
  await button(editor, 'Опрос').click()
  await editor.getByPlaceholder('Вопрос опроса').fill('Куда идем?')
  await editor.getByPlaceholder('Вариант 1').fill('В горы')
  await editor.getByPlaceholder('Вариант 2').fill('На озеро')
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await create(page).click()
  await expect(text).toHaveValue('Привет @OrbitArtist ')
  await expect(editor.getByPlaceholder('Вариант 2')).toHaveValue('На озеро')
  await button(editor, 'Пост').click()
  await button(editor, 'Опрос').click()
  await expect(editor.getByPlaceholder('Вариант 2')).toHaveValue('На озеро')
  await button(editor, 'Опубликовать').click()
  await expect(editor).toHaveCount(0)
  expect(await sent(page)).toMatchObject({
    settings: { poll: { title: 'Куда идем?', list: ['В горы', 'На озеро'] } },
  })
})
async function sent(page: Page) {
  return page.evaluate(() => (window as unknown as { sent: unknown }).sent)
}
const options = (editor: Locator) => editor.getByRole('button', { name: /Настройки публикации/ })
test('Профиль, полная страница, возврат и отложенная публикация', async ({ page }) => {
  const editor = await setup(page, 320, owner)
  await create(page).click()
  await expect(page).toHaveURL(/#\/compose$/)
  await editor.locator('textarea').fill('Собираемся в поход #лес ')
  await options(editor).click()
  await chooseOption(editor.getByRole('combobox', { name: 'Видимость' }), '1')
  await chooseOption(editor.getByRole('combobox', { name: 'Язык' }), 'en')
  const date = editor.locator('input[type=datetime-local]')
  await date.fill('2038-01-12T15:30')
  const time = await date.evaluate(
    (el) => new Date((el as HTMLInputElement).value).getTime() / 1000
  )
  await fits(editor)
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(owner + '$'))
  await create(page).click()
  await expect(options(editor)).toHaveText(/English/)
  await button(editor, 'Опубликовать').click()
  await expect(page).toHaveURL(new RegExp(owner + '$'))
  expect(await sent(page)).toMatchObject({
    message: 'Собираемся в поход #лес',
    tags: ['лес'],
    language: 'en',
    settings: { f: '1', t: time },
  })
  await create(page).click()
  await expect(editor.locator('textarea')).toHaveValue('')
})
test('Правка карточки сохраняет исходный пост и отдельный черновик', async ({ page }) => {
  const editor = await setup(page)
  await create(page).click()
  await editor.locator('textarea').fill('Мой черновик')
  await page.keyboard.press('Escape')
  await button(
    page.locator('.post-card').filter({ hasText: 'Первый маршрут' }).locator('header'),
    'Действия'
  ).click()
  await page.getByRole('menuitem', { name: 'Изменить', exact: true }).click()
  await expect(editor.locator('textarea')).toHaveValue('Первый маршрут')
  await editor.locator('textarea').fill('Наш маршрут')
  await button(editor, 'Сохранить').evaluate((el) => {
    ;(el as HTMLElement).click()
    ;(el as HTMLElement).click()
  })
  await page.keyboard.press('Escape')
  await expect(editor.locator('textarea')).toBeDisabled()
  await expect(editor).toHaveCount(0)
  expect(await sent(page)).toMatchObject({
    message: 'Наш маршрут',
    txidEdit: id,
    tags: ['маршрут'],
  })
  expect(await page.evaluate(() => (window as unknown as { attempts: number }).attempts)).toBe(1)
  await create(page).click()
  await expect(editor.locator('textarea')).toHaveValue('Мой черновик')
  await patchStore(page, 'auth', { address: other })
  await expect(editor).toHaveCount(0)
  await create(page).click()
  await expect(editor.locator('textarea')).toHaveValue('')
})
test('Комментарий из быстрого репоста переносится в расширенный', async ({ page }) => {
  const editor = await setup(page, 390)
  await button(
    page.locator('.post-card').filter({ hasText: 'Привал у озера' }).locator('header'),
    'Действия'
  ).click()
  await page.getByRole('menuitem', { name: 'Репост' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Маршрут выходного дня')
  await button(page.getByRole('dialog'), 'Настройки').click()
  await expect(editor.locator('textarea')).toHaveValue('Маршрут выходного дня')
  await expect(button(editor, 'Добавить изображения')).toBeVisible()
  await expect(button(editor, 'Загрузить видео или аудио')).toHaveCount(0)
  await options(editor).click()
  await chooseOption(editor.getByRole('combobox', { name: 'Язык' }), 'de')
  await fits(editor)
  await button(editor, 'Репостнуть').click()
  await expect(editor).toHaveCount(0)
  expect(await sent(page)).toMatchObject({
    message: 'Маршрут выходного дня',
    txidRepost: 'b'.repeat(64),
    language: 'de',
  })
})
test('Статья, блоки и восстановление после закрытия', async ({ page }) => {
  const editor = await setup(page)
  await create(page).click()
  await button(editor, 'Статья').click()
  await editor.getByPlaceholder('Заголовок статьи').fill('По тропе')
  const body = editor.locator('.tiptap')
  await body.click()
  await page.keyboard.type('/')
  await expect(editor.locator('.suggest')).toBeInViewport({ ratio: 1 })
  await expect(editor.locator('.suggest')).toHaveAttribute('data-placement', /^(top|bottom)/)
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('День первый')
  await expect(body.locator('h2')).toHaveText('День первый')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('Поход начался')
  const cover = editor.getByTestId('article-heading').locator('img')
  await editor.locator('.article-title').evaluate((el) => {
    const data = new DataTransfer()
    const png = atob(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    )
    data.items.add(
      new File([Uint8Array.from(png, (c) => c.charCodeAt(0))], 'cover.png', { type: 'image/png' })
    )
    el.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data })
    )
  })
  await expect(cover).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await create(page).click()
  await expect(body.locator('h2')).toHaveText('День первый')
  await expect(body).toContainText('Поход начался')
  await expect(cover).toBeVisible()
  await button(editor, 'Удалить обложку').click()
  await editor.getByPlaceholder(/Добавьте теги/).fill('лес')
  await button(editor, 'Опубликовать').click()
  await expect(editor).toHaveCount(0)
  expect(await sent(page)).toMatchObject({
    caption: 'По тропе',
    tags: ['лес'],
    settings: { v: 'a', version: 2 },
    articleContent: { blocks: [{ type: 'header' }, { type: 'paragraph' }] },
  })
})
test('Окно на узком экране, изображение, кадрирование и удаление черновика', async ({ page }) => {
  const editor = await setup(page)
  await create(page).click()
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(options(editor)).toBeInViewport({ ratio: 0.99 })
  await expect(button(editor, 'Опубликовать')).toBeInViewport({ ratio: 0.99 })
  await page.setViewportSize({ width: 320, height: 620 })
  await editor
    .locator('input[type=file][accept="image/*"]')
    .setInputFiles(['e2e/fixtures/test-video.jpg', 'e2e/fixtures/test-video-portrait.jpg'])
  await expect(editor.locator('img[src^="data:"]')).toHaveCount(2)
  await fits(editor)
  await button(editor, 'Редактировать изображение').click()
  const edit = page.getByRole('dialog', { name: 'Редактировать изображение' })
  await button(edit, 'Обрезка').click()
  await expect(edit.locator('.crop')).toBeVisible()
  await button(edit, 'Применить').click()
  await expect(edit).toHaveCount(0)
  await button(editor, 'Удалить изображение').click()
  await expect(editor.locator('img[src^="data:"]')).toHaveCount(1)
  await button(editor, 'Очистить').click()
  await button(page.getByRole('dialog', { name: 'Очистить черновик?' }), 'Очистить').click()
  await expect(editor.locator('img[src^="data:"]')).toHaveCount(0)
})

// Подменяем сервис до загрузки страницы. Файлы и кадры обрабатываются в браузере.
async function media(page: Page) {
  await page.route(/\/services\/peertube\/peertube-video-service\.ts(\?.*)?$/, async (route) => {
    if (new URL(route.request().url()).searchParams.has('original')) return route.continue()
    await route.fulfill({
      contentType: 'text/javascript',
      body: `
 export * from '/src/services/peertube/peertube-video-service.ts?original'
 let index=0
 export async function uploadVideoToPeertube({file}){
 const host='video.example.org'
 const uuid='part-'+(++index)
 const isAudio=file.type.startsWith('audio/')
 if(!isAudio)await new Promise(resolve=>window.releaseUpload=resolve)
 return {host,uuid,isAudio,pointer:'peertube://'+host+'/'+uuid}
 }`,
    })
  })
  await page.route(/\/services\/peertube\/peertube-videos\.ts(\?.*)?$/, async (route) => {
    if (new URL(route.request().url()).searchParams.has('original')) return route.continue()
    await route.fulfill({
      contentType: 'text/javascript',
      body: `
        export * from '/src/services/peertube/peertube-videos.ts?original'
        export async function saveVideoCover(){ window.savedCover=true }
        export async function getInstanceVideoCover(){ return null }
      `,
    })
  })
  const editor = await setup(page, 390)
  await patchStore(page, 'auth', { keyPair: {} })
  await create(page).click()
  return editor
}
test('Видеофайл, кадр и отмена автоматической публикации', async ({ page }) => {
  skipWithoutWebKitMedia()
  const editor = await media(page)
  await editor.locator('input[accept^="video"]').setInputFiles('e2e/fixtures/test-video.mp4')
  await editor.getByPlaceholder('Заголовок видео').fill('Озеро')
  await editor.getByPlaceholder(/Добавьте теги/).fill('поход')
  await button(editor, 'Изменить обложку').click()
  const dialog = page.getByRole('dialog', { name: 'Обложка' })
  const range = dialog.getByRole('slider')
  await range.evaluate((el) => {
    ;(el as HTMLInputElement).value = '15'
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await expect(dialog.getByText('Кадр 0:15')).toBeVisible()
  await expect(button(dialog, 'Готово')).toBeInViewport()
  await button(dialog, 'Готово').click()
  await button(editor, 'Опубликовать').click()
  await expect(button(editor, 'Не публиковать')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/#\/compose$/)
  await button(editor, 'Не публиковать').click()
  await page.evaluate(() => (window as unknown as { releaseUpload: () => void }).releaseUpload())
  await expect(editor.getByText(/Видео PeerTube прикреплено/)).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { savedCover: boolean }).savedCover))
    .toBe(true)
  expect(await sent(page)).toBeUndefined()
  await button(editor, 'Опубликовать').click()
  await expect(editor).toHaveCount(0)
  expect(await sent(page)).toMatchObject({
    caption: 'Озеро',
    url: 'peertube://video.example.org/part-1',
  })
})
test('Две аудиозаписи, переименование, порядок и обложка', async ({ page }) => {
  const editor = await media(page)
  await editor
    .locator('input[accept^="video"]')
    .setInputFiles(['e2e/fixtures/test-audio.mp3', 'e2e/fixtures/test-audio.mp3'])
  const audio = editor.getByTestId('composer-audios')
  await expect(audio.getByRole('textbox')).toHaveCount(2)
  await audio.getByRole('textbox').last().fill('Вступление')
  await audio.locator('.grip').last().press('ArrowUp')
  await expect(audio.getByRole('textbox').first()).toHaveValue('Вступление')
  await button(audio, 'Изменить обложку').click()
  const dialog = page.getByRole('dialog', { name: 'Обложка' })
  await dialog.locator('input[type=file]').setInputFiles('e2e/fixtures/test-video.jpg')
  await expect(dialog.getByText('Своя картинка')).toBeVisible()
  await expect(button(dialog, 'Готово')).toBeInViewport()
  await button(dialog, 'Готово').click()
  await fits(editor)
  await editor.getByRole('textbox', { name: 'Название', exact: true }).fill('Аудиокнига')
  await editor.getByPlaceholder(/Добавьте теги/).fill('книга')
  await button(editor, 'Опубликовать').click()
  await expect(editor).toHaveCount(0)
  expect(await sent(page)).toMatchObject({ url: 'peertube://video.example.org/part-2/audio' })
})

test('Обложка, импорт Markdown и предпросмотр статьи', async ({ page }) => {
  test.setTimeout(90_000)
  const editor = await setup(page)
  await create(page).click()
  await checkArticleTools(editor)
})

test('Вставка Markdown в пост и статью', async ({ page }) => {
  const editor = await setup(page)
  await create(page).click()
  await checkMarkdownPaste(editor)
})

test.describe('Списки на узком экране', () => {
  test.use({ hasTouch: true })
  test('выбор языка касанием и закрытие списка без выхода из редактора', async ({ page }) => {
    const editor = await setup(page, 320, owner)
    await create(page).tap()
    await options(editor).tap()
    const language = editor.getByRole('combobox', { name: 'Язык' })
    await language.tap()
    const list = page.getByRole('listbox', { name: 'Язык' })
    await expect(list).toBeInViewport({ ratio: 1 })
    await list.getByRole('option', { name: 'English', exact: true }).tap()
    await expect(language).toHaveText('English')
    await expect(list).toBeHidden()
    await language.tap()
    await expect(list.getByRole('option', { name: 'English', exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await language.press('Escape')
    await expect(list).toBeHidden()
    await expect(editor).toBeVisible()
    await fits(editor)
  })
})

import { expect, test, type Page } from '@playwright/test'
import { useMockNode, type MockNodeData } from './support/mock-node'
const entry = '/src/designs/orbit/feed.html#'
const txid = 'a'.repeat(64)
const second = 'b'.repeat(64)
const locked = 'c'.repeat(64)
const repost = 'd'.repeat(64)
const gone = 'e'.repeat(64)
const address = 'POrbitArticle111111111111111111111'
const post = '/post/' + txid
function fixtures(): MockNodeData {
  return {
    profiles: [{ address, name: 'Студия полевых заметок', reputation: 250 }],
    posts: [
      {
        address,
        txid,
        message: 'Вечерние наблюдения',
        caption: 'Как свет меняет город',
        comments: 4,
        settings: { poll: { title: 'Ваш выбор', list: ['Утро', 'Вечер'] } },
      },
      { address, txid: second, message: 'Другая статья' },
      {
        address,
        txid: locked,
        message: 'Закрытая публикация',
        settings: { f: '1' },
        comments: 2,
        images: ['https://example.invalid/closed.jpg'],
        tags: ['закрыто'],
      },
      { address, txid: repost, message: 'Подпись к репосту', repost: locked, byIdOnly: true },
      { address, txid: gone, message: 'Старое содержание', deleted: true, byIdOnly: true },
    ],
    comments: [
      { id: 'root', address, postid: txid, message: 'Первая запись', scoreUp: 2 },
      {
        id: 'hidden',
        address,
        postid: txid,
        message: 'Текст под скрытием',
        blockedByPostAuthor: true,
      },
      {
        id: 'reply',
        address,
        postid: txid,
        message: 'Ответ в ветке',
        parentid: 'root',
        answerid: 'root',
      },
      {
        id: 'vote',
        address,
        postid: txid,
        message: 'Голос',
        pollVote: { index: 1, option: 'Тестовое голосование' },
      },
    ],
  }
}
async function prepare(page: Page, data = fixtures()) {
  await page.addInitScript(() => localStorage.setItem('bastyon_locale', 'ru'))
  await useMockNode(page, data)
  const calls: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && /\/get(comments|rawtransactionwithmessagebyid)$/.test(r.url()))
      calls.push(r.url().split('/').pop()!)
  })
  return calls
}
test('Лента, окно чтения, отдельная страница и возврат', async ({ page }) => {
  const calls = await prepare(page)
  await page.goto(entry + '/')
  const card = page.locator('article').first()
  await expect(card).toContainText('Вечерние наблюдения')
  expect(calls).not.toContain('getcomments')
  await card.getByRole('link', { name: 'Открыть пост' }).click()
  const modal = page.getByRole('dialog')
  await expect(modal.getByText('Первая запись')).toBeVisible()
  await expect(modal.getByText('Ответ в ветке')).toHaveCount(0)
  const sort = modal.getByRole('button', { name: 'Сортировка:' })
  await sort.click()
  const selected = page.getByRole('menuitemradio', { checked: true })
  await expect(selected).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sort).toBeFocused()
  await expect(modal).toBeVisible()
  await modal.getByRole('link', { name: 'Открыть отдельной страницей' }).click()
  await expect(page).toHaveURL(new RegExp('#' + post + '$'))
  await expect(modal).toHaveCount(0)
  await expect(page.getByText('Первая запись')).toBeVisible()
  await page.goBack()
  await expect(page.locator('article')).toHaveCount(3)
})
for (const width of [320, 1440]) {
  test('Ветка, голос в опросе, скрытие и сортировка на ширине ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    const calls = await prepare(page)
    await page.goto(entry + post)
    await expect(page.getByText('Первая запись')).toBeVisible()
    await expect(page.getByText('Текст под скрытием')).toHaveCount(0)
    await expect(page.getByText('Комментарии (3)')).toBeVisible()
    await expect(page.getByText(/Тестовое голосование/)).toHaveCount(0)
    await page.getByRole('button', { name: 'Показать всё равно' }).click()
    await expect(page.getByText('Текст под скрытием')).toBeVisible()
    await page.getByRole('button', { name: 'Сортировка:' }).click()
    await page.getByRole('menuitemradio', { name: 'Сначала новые' }).click()
    await expect(page.getByRole('button', { name: 'Сортировка:' })).toContainText('Сначала новые')
    await expect(page.locator('[data-comment-id]').first()).toHaveAttribute(
      'data-comment-id',
      'hidden'
    )
    expect(calls.filter((c) => c === 'getcomments')).toHaveLength(1)
    await page.getByRole('button', { name: 'Ответы (1)' }).click()
    await expect(page.getByText('Ответ в ветке')).toBeVisible()
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true)
    await page.getByRole('button', { name: 'Свернуть ответы' }).click()
    await expect(page.getByText('Ответ в ветке')).toHaveCount(0)
    await page.getByRole('button', { name: 'Ответы (1)' }).click()
    await expect(page.getByText('Ответ в ветке')).toBeVisible()
    expect(calls.filter((c) => c === 'getcomments')).toHaveLength(2)
  })
}
test('Прямая ссылка на ответ, смена комментария и поста', async ({ page }) => {
  await prepare(page)
  await page.goto(entry + post + '?commentid=reply&parentid=root')
  await expect(page.locator('[data-highlighted=true]')).toContainText('Ответ в ветке')
  await page.goto(entry + post + '?commentId=root')
  await expect(page.locator('[data-highlighted=true]')).toContainText('Первая запись')
  await page.goto(entry + '/post/' + second)
  await expect(page.getByText('Нет комментариев')).toBeVisible()
  await expect(page.locator('[data-comment-id]')).toHaveCount(0)
})
test('Страницы комментариев, обновление без потери раскрытых записей', async ({ page }) => {
  const data = fixtures()
  data.comments = Array.from({ length: 36 }, (_, i) => ({
    id: String(i),
    postid: txid,
    address,
    message: 'Комментарий ' + i,
  }))
  data.posts[0]!.comments = 36
  await prepare(page, data)
  await page.goto(entry + post)
  const list = page.locator('[data-comment-id]')
  await expect(list).toHaveCount(16)
  await page.getByRole('button', { name: 'Показать все' }).click()
  await expect(list).toHaveCount(36)
  await page.getByRole('button', { name: 'Обновить', exact: true }).click()
  await expect(list).toHaveCount(36)
  await page.getByRole('button', { name: 'Свернуть', exact: true }).click()
  await expect(list).toHaveCount(0)
  await page.getByRole('button', { name: /Развернуть комментарии/ }).click()
  await expect(list).toHaveCount(36)
})
test('Битый адрес, отсутствующая и удаленная публикации', async ({ page }) => {
  const calls = await prepare(page)
  await page.goto(entry + '/post/bad')
  await expect(page.getByText('Пост не найден')).toBeVisible()
  expect(calls).toHaveLength(0)
  await page.goto(entry + '/post/' + '9'.repeat(64))
  await expect.poll(() => calls.length).toBe(1)
  await expect(page.getByText('Пост не найден')).toBeVisible()
  await page.goto(entry + '/post/' + gone)
  await expect(page.getByText('Публикация удалена')).toBeVisible()
  await expect(page.getByText('Старое содержание')).toHaveCount(0)
})
test('Ограничение оригинала действует в посте и во встройке', async ({ page }) => {
  const calls = await prepare(page)
  for (const path of ['/post/' + locked, '/post/' + repost, '/embed/post/' + repost]) {
    await page.goto(entry + path)
    await expect(page.getByText(/только подписчикам/)).toBeVisible()
    await expect(page.getByText(/Закрытая публикация|Подпись к репосту|закрыто/)).toHaveCount(0)
    await expect(page.locator('img[src*=closed]')).toHaveCount(0)
    await expect(page.locator('select')).toHaveCount(0)
  }
  expect(calls).not.toContain('getcomments')
})
test('Встроенный пост изолирован, ссылки открывают верхнее окно', async ({ page }) => {
  const data = fixtures()
  data.posts[0]!.message = 'См. https://bastyon.com/post?s=' + second
  const calls = await prepare(page, data)
  await page.goto(entry + '/embed' + post)
  const open = page.getByRole('link', { name: 'Открыть в Bastyon' })
  await expect(open).toHaveAttribute('target', '_top')
  await expect(open).toHaveAttribute('href', new URL(post, page.url()).href)
  await expect(page.getByRole('link', { name: /https:/ })).toHaveAttribute('target', '_top')
  await expect(page.locator('aside,nav,select')).toHaveCount(0)
  expect(calls).not.toContain('getcomments')
})

test('Голоса и обсуждение из одного ответа, копирование ссылки и кода вставки', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (value: string) => {
          sessionStorage.setItem('test-copy', value)
        },
      },
    })
  )
  const calls = await prepare(page)
  await page.goto(entry + '/')
  const card = page.locator('article').first()
  await expect(card.getByRole('link', { name: 'Комментарии', exact: true })).toBeVisible()
  await card.getByRole('link', { name: 'Открыть пост' }).click()
  const reader = page.getByRole('dialog')
  await expect(reader.getByRole('progressbar', { name: 'Вечер' })).toHaveAttribute('value', '1')
  await expect(reader.getByRole('link', { name: 'Развернуть комментарии (3)' })).toBeVisible()
  expect(calls.filter((c) => c === 'getcomments')).toHaveLength(1)
  await reader
    .locator('[data-comment-id=root]')
    .getByRole('button', { name: 'Скопировать ссылку' })
    .click()
  const copied = () => page.evaluate(() => sessionStorage.getItem('test-copy'))
  await expect.poll(copied).toBe(new URL(post + '?commentid=root', page.url()).href)
  await reader.getByRole('button', { name: 'Поделиться' }).click()
  const dialog = page.getByRole('dialog', { name: 'Поделиться' })
  const url = new URL(post, page.url()).href
  await expect(dialog.getByRole('link', { name: 'Telegram' })).toHaveAttribute(
    'href',
    new RegExp(encodeURIComponent(url))
  )
  await expect(dialog.getByRole('link', { name: 'В блокчейне' })).toHaveAttribute(
    'href',
    '#/explorer/tx/' + txid
  )
  await dialog.getByRole('button', { name: 'Скопировать ссылку' }).click()
  await expect.poll(copied).toBe(url)
  await dialog.getByRole('button', { name: 'Скопировать код вставки' }).click()
  await expect.poll(copied).toContain(new URL('/embed' + post, page.url()).href)
  await dialog.getByRole('link', { name: 'В блокчейне' }).click()
  const chain = page.getByRole('dialog', { name: 'В блокчейне' })
  await expect(chain).toBeVisible()
  await expect(
    chain.getByRole('link', { name: 'Открыть в блокчейн-обозревателе' })
  ).toHaveAttribute('href', '#/explorer/tx/' + txid)
  await page.keyboard.press('Escape')
  await expect(chain).toHaveCount(0)
  await expect(dialog).toHaveCount(0)
  await expect(reader).toBeVisible()
})

test('Переход к ответу до окончания загрузки использует текущий запрос', async ({ page }) => {
  const calls = await prepare(page)
  let release!: () => void
  const deferred = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/getcomments', async (route) => {
    await deferred
    await route.fallback()
  })
  const started = page.waitForRequest('**/getcomments')
  await page.goto(entry + post)
  await started
  await page.evaluate(() => {
    location.hash += '?commentid=reply&parentid=root'
  })
  await expect(page).toHaveURL(/commentid=reply/)
  release()
  await expect(page.locator('[data-highlighted=true]')).toContainText('Ответ в ветке')
  expect(calls.filter((c) => c === 'getcomments')).toHaveLength(2)
})

test('В iframe доступна только встройка, даже после смены адреса', async ({ page }) => {
  await prepare(page)
  await page.goto(entry + '/post/bad')
  await page.evaluate(
    (url) => {
      const frame = document.createElement('iframe')
      frame.src = url
      document.body.append(frame)
    },
    entry + '/embed' + post
  )
  const frame = page.frameLocator('iframe')
  await expect(frame.getByText('Вечерние наблюдения')).toBeVisible()
  await frame.locator('html').evaluate(() => {
    location.hash = '#/'
  })
  await expect(frame.getByText('Пост не найден')).toBeVisible()
  await expect(frame.locator('nav,aside,main')).toHaveCount(0)
})

test('Classic использует тот же пост, дату и ограничения репоста во встройке', async ({ page }) => {
  await prepare(page)
  await page.goto('/embed' + post)
  await expect(page.getByText('Вечерние наблюдения')).toBeVisible()
  await expect(page.getByText(/^\d{2}\.\d{2}\.\d{4}$/)).toBeVisible()
  await page.goto('/embed/post/' + repost)
  await expect(page.getByText(/подписчик/i)).toBeVisible()
  await expect(page.getByText(/Закрытая публикация|Подпись к репосту/)).toHaveCount(0)
  await page.goto('/post/bad')
  await expect(page.getByText('Пост не найден')).toBeVisible()
})

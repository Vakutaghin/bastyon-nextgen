import { test, expect, type Page } from '@playwright/test'
import { patchStore } from './support/orbit-store'
import { useMockNode } from './support/mock-node'

const entry = '/src/designs/orbit/feed.html#/'
const txid = 'a'.repeat(64)
const root = 'b'.repeat(64)
const child = 'c'.repeat(64)
const other = 'd'.repeat(64)
const reader = 'POrbitReader111111111111111111111'
const author = 'POrbitStudio111111111111111111111'
const visitor = 'POrbitVisitor11111111111111111111'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const bounds = (page: Page) =>
  page.locator('main').evaluate((el) => [el.getBoundingClientRect().left, el.clientWidth])
async function prepare(page: Page, width = 1440, myScore = 0) {
  await page.setViewportSize({ width, height: 860 })
  await page.addInitScript(() => {
    localStorage.setItem('bastyon_locale', 'ru')
    localStorage.setItem('bastyon_page_width', 'limited')
  })
  await useMockNode(page, {
    profiles: [
      { address: author, name: 'Студия' },
      { address: reader, name: 'Читатель' },
      { address: visitor, name: 'Путник' },
    ],
    posts: [
      {
        txid,
        address: author,
        caption: 'Утренний маршрут',
        message: 'Прогулка по городу',
        comments: 3,
        lastComment: root,
      },
    ],
    comments: [
      {
        id: root,
        address: author,
        postid: txid,
        message: 'Начнем с набережной',
        scoreUp: 2,
        myScore,
      },
      {
        id: child,
        address: visitor,
        postid: txid,
        message: 'Увидимся у моста',
        parentid: root,
        answerid: root,
      },
      { id: other, address: visitor, postid: txid, message: 'Более ранняя реплика' },
    ],
    recentCommentIds: [child, other, root],
    recommended: [author, visitor],
    tags: ['город', 'мосты'],
    boosts: [{ txid: 'e'.repeat(64), boost: 3000000000 }],
    apps: [
      ...Array.from({ length: 10 }, (_, n) => ({
        id: 'atlas' + n,
        name: n === 0 ? 'Атлас города' : 'Маршрут ' + n,
        scope: 'atlas' + n + '.invalid',
        ad: { r: 10 },
      })),
      { id: 'blocked', name: 'Без рейтинга', scope: 'blocked.invalid' },
    ],
  })
  const calls: string[] = []
  page.on('request', (req) => {
    if (req.method() === 'POST') calls.push(req.url().split('/').pop()!)
  })
  await page.goto(entry)
  const card = page.locator('.post-card').first()
  await expect(card).toContainText('Утренний маршрут')
  return {
    card,
    calls,
    recent: page.locator('[aria-labelledby=orbit-recent]'),
    shelf: page.locator('[aria-labelledby=services-shelf-title]'),
  }
}
async function login(page: Page) {
  await patchStore(page, 'auth', {
    address: reader,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: {
      name: 'Читатель',
      comment_unspent: 3,
      comment_score_unspent: 3,
      reputation: 120,
    },
  })
}
for (const width of [320, 390, 820, 1024, 1440]) {
  test('Свежие комментарии и сервисы на ширине ' + width, async ({ page }) => {
    const { recent, shelf, calls } = await prepare(page, width)
    await expect(shelf.getByRole('link', { name: /Атлас города/ })).toHaveAttribute(
      'href',
      '#/app/atlas0?from=shelf'
    )
    await expect(shelf.getByRole('link', { name: 'Все сервисы' })).toHaveAttribute(
      'href',
      '#/miniapps'
    )
    const start = await bounds(page)
    if (width <= 1024) {
      expect(calls).not.toContain('getlastcomments')
      await button(page, 'Показать боковую панель').click()
    }
    await expect(recent.getByRole('link')).toHaveCount(2)
    await expect(recent).not.toContainText('Более ранняя реплика')
    await expect(recent.getByRole('link').first()).toContainText('Путник')
    await expect(recent.getByRole('link').first()).toContainText('Студия')
    for (const mode of ['dark', 'light']) {
      await page.evaluate(
        (value) => document.documentElement.setAttribute('data-theme', value),
        mode
      )
      expect(await bounds(page)).toEqual(start)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width
      )
    }
    await recent.getByText('Увидимся у моста').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp('commentid=' + child + '&parentid=' + root))
    await expect(page.locator('[data-comment-id="' + child + '"]')).toHaveAttribute(
      'data-highlighted',
      'true'
    )
    expect(await bounds(page)).toEqual(start)
    expect(calls.filter((item) => item === 'getlastcomments')).toHaveLength(1)
  })
}
test('Скрытие сервисов сохраняется, а панели не сбрасываются между лентой и постом', async ({
  page,
}) => {
  const { shelf, recent, calls, card } = await prepare(page)
  await expect(recent.getByRole('link')).toHaveCount(2)
  await button(page, 'Скрыть из ленты').click()
  await expect(shelf).toHaveCount(0)
  await button(page, 'Свернуть меню').click()
  await button(page, 'Скрыть боковую панель').click()
  const initial = await bounds(page)
  await card.getByRole('link', { name: /Начнем с набережной/ }).click()
  await expect(page.locator('[data-comment-id="' + root + '"]')).toBeVisible()
  expect(await bounds(page)).toEqual(initial)
  await page.goBack()
  await expect(card).toBeVisible()
  expect(await bounds(page)).toEqual(initial)
  await page.reload()
  await expect(card).toBeVisible()
  await expect(recent.getByRole('link')).toHaveCount(2)
  await expect(shelf).toHaveCount(0)
  expect(calls.filter((item) => item === 'getapps')).toHaveLength(1)
})
test('Превью загружает только выбранную ветку, ответ адресован комментарию', async ({ page }) => {
  await page.route(/\/features\/posts\/comments\/comment-(sender|scoring)\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
 export async function sendNewComment(...args){window.previewReply=args;return 'sent'}
 export async function sendCommentScore(){return 'voted'}
 export async function sendComment(){}
 export async function sendPollVote(){}
 `,
    })
  )
  const { card, calls } = await prepare(page, 390)
  await login(page)
  await button(page, 'Нравится: 2').click()
  await expect(button(page, 'Нравится: 3')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Ответить автору').click()
  const reply = card.locator('textarea')
  await expect(reply).toHaveValue('@Студия, ')
  expect(calls).not.toContain('getcomments')
  await reply.fill('На рассвете')
  await button(page, 'Отправить').click()
  await expect(card.locator('[data-comment-id=sent]')).toContainText('На рассвете')
  await expect(card.locator('[data-comment-id="' + child + '"]')).toBeVisible()
  expect(
    (
      await page.evaluate(() => (window as unknown as { previewReply: string[] }).previewReply)
    ).slice(0, 4)
  ).toEqual([txid, root, root, 'На рассвете'])
  expect(calls.filter((item) => item === 'getcomments')).toHaveLength(1)
})
test('Повторная оценка недоступна, ответы можно раскрыть без входа', async ({ page }) => {
  const { card, calls } = await prepare(page, 820, 1)
  await button(page, 'Ответы (1)').click()
  await expect(card.getByText('Увидимся у моста')).toBeVisible()
  expect(calls.filter((item) => item === 'getcomments')).toHaveLength(1)
  await login(page)
  await expect(button(page, 'Нравится: 2')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Нравится: 2')).toBeDisabled()
})
test('Действия автора и продвижение, проверка суммы и смена аккаунта', async ({ page }) => {
  const { card } = await prepare(page, 320)
  await login(page)
  await card.locator('header').getByRole('button', { name: 'Действия' }).click()
  await expect(page.getByRole('menuitem', { name: 'Начать чат' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Подписаться' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Продвинуть' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Утренний маршрут')
  await dialog.getByRole('textbox').fill('1,2')
  await expect(dialog.getByRole('alert')).toContainText('Минимум')
  await dialog.getByRole('textbox').fill('2,500000001')
  await expect(dialog.getByRole('alert')).toBeVisible()
  await dialog.getByRole('textbox').fill('2,5')
  await expect(dialog.getByRole('textbox')).toHaveValue('2.5')
  await expect(dialog).toContainText(/Для 100 %/)
  await patchStore(page, 'auth', { address: author })
  await expect(dialog).toHaveCount(0)
})

test('Выбор сервиса с клавиатуры и скрытие панели после выбора тега', async ({ page }) => {
  const { shelf } = await prepare(page, 820)
  const next = shelf.getByRole('button', { name: 'Следующий' })
  await next.press('Enter')
  await expect
    .poll(() => shelf.locator('.tiles').evaluate((elem) => elem.scrollLeft))
    .toBeGreaterThan(0)
  await button(page, 'Показать боковую панель').click()
  await page.getByRole('dialog').getByText('#мосты', { exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('main').getByText('#мосты', { exact: true })).toBeVisible()
})
test('После скрытия правой колонки нет фонового обновления, после открытия данные обновляются', async ({
  page,
}) => {
  await page.clock.install()
  const { calls, recent } = await prepare(page)
  await expect(recent.getByRole('link')).toHaveCount(2)
  await button(page, 'Скрыть боковую панель').click()
  await expect(recent).toHaveCount(0)
  await page.clock.fastForward(62_000)
  expect(calls.filter((item) => item === 'getlastcomments')).toHaveLength(1)
  await button(page, 'Показать боковую панель').click()
  await expect.poll(() => calls.filter((item) => item === 'getlastcomments').length).toBe(2)
})
test('Подписка из рекомендаций и отмена отписки в меню поста', async ({ page }) => {
  await page.route(/\/actions\/user-relations-action\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
 export async function subscribeUser(target){window.followed=target;return 'subscribed'}
 export async function subscribeUserPrivate(){}
 export async function unsubscribeUser(){}
 export async function blockUser(){}
 export async function unblockUser(){}
 `,
    })
  )
  const { card } = await prepare(page)
  await login(page)
  const follow = button(page, 'Подписаться Студия')
  await follow.click()
  await expect(follow).toHaveCount(0)
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { followed: string }).followed))
    .toBe(author)
  await card.locator('header').getByRole('button', { name: 'Действия' }).click()
  await page.getByRole('menuitem', { name: 'Отписаться' }).click()
  await expect(page.getByRole('dialog')).toContainText('Отписаться от пользователя?')
  await page.keyboard.press('Escape')
  await expect(follow).toHaveCount(0)
})

test('Новый сервис с полки открывается в клиенте без истории поиска', async ({ page }) => {
  const { shelf } = await prepare(page)
  await page.route('https://atlas0.invalid/**', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      headers: { 'Cross-Origin-Embedder-Policy': 'credentialless' },
      body: '<!doctype html><meta charset="utf-8"><main>Карта города</main>',
    })
  )
  await shelf.getByRole('link', { name: 'Атлас города', exact: true }).click()
  const map = page.frameLocator('iframe[src^="https://atlas0.invalid"]').getByText('Карта города')
  const loader = page.getByText(/Атлас города.*инициализац/i)
  await expect(loader).toBeVisible({ timeout: 20000 })
  await map.evaluate(() => parent.postMessage({ event: 'loaded' }, '*'))
  await expect(loader).toBeHidden()
  await expect(map).toBeVisible()
})

test('Ссылка с произвольным адресом за пределами полки не запускает сервис', async ({ page }) => {
  await prepare(page)
  await page.goto('/src/designs/orbit/feed.html#/app/blocked?from=shelf&scope=example.invalid')
  await expect(page.getByText('Мини-приложение не найдено.', { exact: true })).toBeVisible({
    timeout: 20000,
  })
  await expect(page.locator('iframe')).toHaveCount(0)
})

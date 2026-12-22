import { expect, test, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { HEIGHT } from './support/mock-node-rpc'
import { patchStore } from './support/orbit-store'

const entry = process.env.E2E_ORBIT_CLIENT === '1' ? '/' : '/src/designs/orbit/feed.html#/'
const me = 'POrbitReader'.padEnd(34, '1')
const author = 'POrbitBeacon'.padEnd(34, '2')
const post = 'a'.repeat(64)
const comment = 'c'.repeat(64)
const root = 'b'.repeat(64)
const text = 'Вид с маяка. ' + 'Наблюдения за морем и птицами. '.repeat(11) + 'Конец заметки.'
const bell = (page: Page) => page.getByRole('button', { name: /^Уведомления/ })
const panel = (page: Page) => page.getByRole('dialog', { name: 'Уведомления', exact: true })
const items = (page: Page) => panel(page).getByTestId('notification-item')

async function setup(page: Page, width = 1440, extra = 0) {
  await page.setViewportSize({ width, height: width === 320 ? 640 : 850 })
  await page.addInitScript(() => localStorage.setItem('bastyon_locale', 'ru'))
  await useMockNode(page, {
    profiles: [
      { address: me, name: 'Читатель', reputation: 700 },
      { address: author, name: 'Маяк', reputation: 520, badges: ['moderator'] },
    ],
    posts: [
      {
        address: author,
        txid: post,
        caption: 'Острова',
        message: 'Утренняя прогулка',
        comments: 3,
      },
    ],
    comments: [
      { id: root, address: me, postid: post, message: 'Первое наблюдение' },
      {
        id: comment,
        parentid: root,
        answerid: root,
        postid: post,
        address: author,
        message: text,
        scoreUp: 3,
        myScore: 1,
      },
      {
        id: 'answer',
        address: me,
        postid: post,
        parentid: root,
        answerid: comment,
        message: 'Спасибо за заметку',
      },
    ],
    subscribes: [author],
  })
  const source = { requests: 0, fail: false, incoming: false }
  await page.route('**/getmissedinfo', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    source.requests++
    const address = route.request().postDataJSON().parameters[0]
    const events =
      address === me
        ? [
            { mesType: 'answer', txid: comment, posttxid: post, parentid: root },
            { mesType: 'subscribe', txid: 'd'.repeat(64) },
            { mesType: 'upvoteShare', txid: 'e'.repeat(64), posttxid: post, upvoteVal: 5 },
            { mesType: 'transaction', txid: 'f'.repeat(64), amount: 250000000 },
            { mesType: 'postfromprivate', txid: post },
            ...Array.from({ length: extra }, (_, i) => ({
              mesType: 'subscribe',
              txid: 'more:' + i,
            })),
          ]
        : []
    if (source.incoming && address === me)
      events.unshift({ mesType: 'subscribe', txid: '9'.repeat(64) })
    const data = [
      { block: HEIGHT + 50 + Number(source.incoming), contentsLang: {} },
      ...events.map((item, index) => ({
        ...item,
        addrFrom: author,
        nblock: HEIGHT + 50 + Number(source.incoming) - index,
        time: Math.floor(Date.now() / 1000) - 300 * (index + 1),
      })),
    ]
    await route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: source.fail
        ? { error: { code: -5, message: 'unavailable' } }
        : { result: 'success', data },
    })
  })
  if (entry === '/') await page.addInitScript(() => localStorage.setItem('bastyon_design', 'orbit'))
  await page.goto(entry)
  await expect(page.locator('main h1')).toBeVisible({ timeout: 30000 })
  await expect(bell(page)).toHaveCount(0)
  expect(source.requests).toBe(0)
  return source
}
async function login(page: Page, address = me) {
  await patchStore(page, 'auth', {
    address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: { address, name: 'Читатель', reputation: 700, id: 3 },
  })
}
async function open(page: Page, count = 5) {
  await expect(bell(page)).toHaveAccessibleName(
    count ? 'Уведомления, непрочитанных: ' + count : 'Уведомления'
  )
  await bell(page).click()
  await expect(panel(page)).toBeVisible()
}
for (const width of [320, 390, 820, 1024, 1440]) {
  test('Уведомления, статусы, фильтры и прочтение на ширине ' + width, async ({ page }) => {
    const source = await setup(page, width)
    await login(page)
    await open(page)
    const box = panel(page)
    await expect(items(page)).toHaveCount(5)
    await expect(items(page).first()).toContainText('Маяк')
    await expect(items(page).first()).toContainText('Вы ответили')
    await expect(items(page).first()).toContainText('Острова')
    await expect(box.getByTestId('notification-like')).toHaveAttribute('aria-pressed', 'true')
    await expect(box.getByTestId('notification-dislike')).toBeDisabled()
    await expect(items(page).first()).not.toContainText('Конец заметки')
    await box.getByRole('button', { name: 'Показать полностью' }).click()
    await expect(items(page).first()).toContainText('Конец заметки')
    await box.getByRole('button', { name: 'Свернуть' }).click()
    for (const id of ['posts', 'coins', 'ratings', 'subscribers', 'comments']) {
      const button = box.locator('[data-filter="' + id + '"]')
      await button.click()
      await expect(button).toHaveAttribute('aria-pressed', 'true')
      await expect(items(page)).toHaveCount(1)
      await expect(items(page)).toHaveAttribute('data-new', 'true')
    }
    expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await expect(box.getByRole('link', { name: 'Настройки' })).toHaveAttribute(
      'href',
      entry === '/' ? '/settings?tab=notifications' : '#/settings?tab=notifications'
    )
    await page.keyboard.press('Escape')
    await expect(box).toHaveCount(0)
    await open(page, 0)
    await expect(items(page)).toHaveCount(5)
    await expect(items(page).first()).toHaveAttribute('data-new', 'false')
    await box.getByRole('button', { name: 'Ожидают подтверждения' }).click()
    await expect(page.getByRole('dialog')).toContainText('Нет активных событий')
    await page.keyboard.press('Escape')
    expect(source.requests).toBe(1)
  })
}
test('Ответ открывает вложенный комментарий и форму, закрытие возвращает к ленте', async ({
  page,
}) => {
  await setup(page, 390)
  await login(page)
  await open(page)
  await panel(page).getByRole('button', { name: 'Ответить' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Вид с маяка')
  await expect(dialog.locator('textarea')).toBeVisible()
  await expect(dialog.locator('textarea')).toBeFocused()
  await dialog.getByRole('button', { name: 'Закрыть', exact: true }).first().click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(entry)
})
test('Подписки, топ, поиск, переход из события в профиль и смена аккаунта', async ({ page }) => {
  const source = await setup(page)
  await login(page)
  const nav = page.locator('aside nav').first()
  await nav.getByRole('button', { name: 'Подписки', exact: true }).click()
  await expect(page).toHaveURL(/feedMode=subscriptions/)
  await nav.getByRole('button', { name: 'Топ аккаунтов' }).click()
  await expect(page).toHaveURL(entry + 'top')
  await page.keyboard.press('/')
  const input = page.getByRole('dialog').getByRole('searchbox')
  await input.fill('Маяк')
  await input.press('Enter')
  await expect(page).toHaveURL((url) =>
    (entry === '/' ? url.pathname + url.search : url.hash.slice(1)).startsWith('/search?q=')
  )
  await open(page)
  await items(page).first().getByRole('button', { name: 'Профиль: Маяк' }).click()
  await expect(page).toHaveURL(entry + author)
  await open(page, 0)
  expect(source.requests).toBe(1)
  await login(page, author)
  await expect(panel(page)).toHaveCount(0)
  await expect.poll(() => source.requests).toBe(2)
  await open(page, 0)
  await expect(panel(page)).toContainText('Нет новых уведомлений')
  await expect(items(page)).toHaveCount(0)
})
for (const width of [320, 1440]) {
  test('Счетчик уведомлений в одну строку при ширине ' + width, async ({ page }) => {
    await setup(page, width, 7)
    await login(page)
    const badge = bell(page).locator('b')
    async function checkBadge(text: string) {
      await expect(badge).toHaveText(text)
      await expect(badge).toBeInViewport({ ratio: 1 })
      const lines = await badge.evaluate((element) => {
        const range = document.createRange()
        range.selectNodeContents(element)
        return range.getClientRects().length
      })
      expect(lines).toBe(1)
    }
    await checkBadge('12')
    await patchStore(page, 'notifications', {
      items: Array.from({ length: 100 }, (_, i) => ({
        id: 'subscription-' + i,
        type: 'subscribe',
        nblock: HEIGHT + i + 1,
      })),
    })
    await checkBadge('99+')
  })

  test('Очистка в шапке охватывает весь выбранный раздел при ширине ' + width, async ({ page }) => {
    await setup(page, width, 24)
    await login(page)
    await open(page, 29)
    const box = panel(page)
    const header = box.locator('header').first()
    const clear = (name: string) => header.getByRole('button', { name, exact: true })
    await expect(clear('Скрыть все')).toBeInViewport({ ratio: 1 })
    await box.locator('[data-filter=subscribers]').click()
    await expect(items(page)).toHaveCount(20)
    const group = clear('Скрыть подписчиков')
    await expect(group).toBeInViewport({ ratio: 1 })
    await items(page).last().scrollIntoViewIfNeeded()
    await expect(group).toBeInViewport({ ratio: 1 })
    await group.click()
    await expect(group).toHaveCount(0)
    await box.getByRole('button', { name: /^Все/ }).click()
    await expect(items(page)).toHaveCount(4)
    await clear('Скрыть все').click()
    await expect(box).toContainText('Нет новых уведомлений')
    await expect(clear('Скрыть все')).toHaveCount(0)
  })
}

test('Меню с клавиатуры, пагинация, скрытие события, всего раздела и списка', async ({ page }) => {
  await setup(page, 820, 20)
  await login(page)
  await open(page, 25)
  const box = panel(page)
  await expect(items(page)).toHaveCount(20)
  await box.getByRole('button', { name: 'Показать ещё' }).click()
  await expect(items(page)).toHaveCount(25)
  await items(page).first().getByRole('button', { name: 'Ещё' }).press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'В блокчейне' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Скрыть уведомление' }).click()
  await expect(items(page)).toHaveCount(24)
  await items(page).first().getByRole('button', { name: 'Ещё' }).click()
  await page.getByRole('menuitem', { name: 'Скрыть подписчиков' }).click()
  await expect(items(page)).toHaveCount(3)
  await box.locator('[data-filter=ratings]').click()
  await box.getByRole('button', { name: 'Скрыть оценки' }).click()
  await expect(box).toContainText('Таких уведомлений пока нет')
  await box.getByRole('button', { name: /^Все/ }).click()
  await expect(items(page)).toHaveCount(2)
  await box.getByRole('button', { name: 'Скрыть все' }).click()
  await expect(box).toContainText('Нет новых уведомлений')
  await page.keyboard.press('Escape')
  await open(page, 0)
  await expect(box).toContainText('Нет новых уведомлений')
})
test('Повтор после ошибки ноды', async ({ page }) => {
  const source = await setup(page)
  source.fail = true
  await login(page)
  await bell(page).click()
  const box = panel(page)
  await expect(box.getByRole('alert')).toContainText('Не удалось загрузить', { timeout: 15000 })
  source.fail = false
  await box.getByRole('button', { name: 'Повторить' }).click()
  await expect(items(page)).toHaveCount(5)
  await expect(box.getByRole('alert')).toHaveCount(0)
})
test('Ожидающие операции владельца и превью поста до подтверждения', async ({ page }) => {
  await setup(page, 320)
  await login(page)
  await expect(bell(page)).toBeVisible()
  const draft = {
    id: '1'.repeat(64),
    address: me,
    caption: 'Полевой дневник',
    message: 'Дорога к морю',
    images: [],
    tags: [],
    type: 'share',
    createdAt: Date.now(),
    expiresAt: Date.now() + 600000,
  }
  await patchStore(page, 'pending-posts', {
    pendingByAddress: {
      [me]: [draft],
      [author]: [{ ...draft, id: '2'.repeat(64), address: author, caption: 'Другой аккаунт' }],
    },
  })
  const button = page.getByRole('button', { name: /^Ожидают подтверждения/ })
  await expect(button).toContainText('1')
  await button.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Полевой дневник')
  await expect(dialog).not.toContainText('Другой аккаунт')
  await dialog.getByRole('button', { name: 'Перейти к посту' }).click()
  await expect(dialog).toContainText('Дорога к морю')
  await patchStore(page, 'pending-posts', {
    pendingByAddress: { [me]: [{ ...draft, confirmedAt: Date.now() }] },
  })
  await expect(dialog).toContainText('Пост подтверждён сетью')
  await page.keyboard.press('Escape')
  await expect(button).toHaveCount(0)
})
test('После восстановления сети новое событие открывает профиль из всплывающего уведомления', async ({
  page,
}) => {
  const source = await setup(page)
  await login(page)
  await open(page)
  await page.keyboard.press('Escape')
  await expect(bell(page)).toHaveAccessibleName('Уведомления')
  await patchStore(page, 'notificationSettings', { sound: false })
  source.incoming = true
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await page.getByRole('button', { name: /Новый подписчик/ }).click()
  await expect(page).toHaveURL(entry + author)
  await open(page, 1)
  await expect(items(page)).toHaveCount(6)
  await expect(items(page).first()).toHaveAttribute('data-new', 'true')
  await expect(items(page).nth(1)).toHaveAttribute('data-new', 'false')
})
test('Отмена дизлайка сохраняет список и не отправляет оценку', async ({ page }) => {
  await setup(page, 390)
  await login(page)
  await open(page)
  const down = panel(page).getByTestId('notification-dislike')
  await expect(down).toBeDisabled()
  await patchStore(page, 'auth', {
    userProfile: { reputation: -1, comment_spent: 9, comment_unspent: 1 },
  })
  await patchStore(page, 'notifications', {
    commentScores: {
      [comment]: {
        id: comment,
        address: author,
        myScore: 0,
        scoreUp: 3,
        scoreDown: 0,
        deleted: false,
      },
    },
  })
  const sent: string[] = []
  page.on('request', (req) => {
    if (req.url().includes('sendrawtransaction')) sent.push(req.url())
  })
  await down.click()
  await expect(page.getByRole('dialog', { name: 'Поставить дизлайк?' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(down).toBeEnabled()
  await expect(down).toHaveAttribute('aria-pressed', 'false')
  expect(sent).toEqual([])
})
test('Скрытие и прочтение сохраняются при повторном входе, список доступен при ошибке сети', async ({
  page,
}) => {
  const source = await setup(page, 390)
  await login(page)
  await open(page)
  const box = panel(page)
  await box.locator('[data-filter=ratings]').click()
  await box.getByRole('button', { name: 'Скрыть оценки' }).click()
  await page.keyboard.press('Escape')
  await expect(bell(page)).toHaveAccessibleName('Уведомления')
  await page.reload()
  await expect(page.locator('main h1')).toBeVisible()
  source.fail = true
  await login(page)
  await bell(page).click()
  await expect(box.getByRole('alert')).toBeVisible({ timeout: 15000 })
  await expect(items(page)).toHaveCount(4)
  await expect(box.locator('[data-filter=ratings]')).toHaveCount(0)
  await expect(items(page).first()).toHaveAttribute('data-new', 'false')
  source.fail = false
  await box.getByRole('button', { name: 'Повторить' }).click()
  await expect(box.getByRole('alert')).toHaveCount(0)
  await expect(items(page)).toHaveCount(4)
})
test('Настройки аккаунта фильтруют уже открытое окно и счетчик', async ({ page }) => {
  await setup(page)
  await login(page)
  await open(page)
  const box = panel(page)
  await patchStore(page, 'notificationSettings', { answers: false, transactions: false })
  await expect(items(page)).toHaveCount(3)
  await expect(box.locator('[data-filter=comments], [data-filter=coins]')).toHaveCount(0)
  await expect(box.getByRole('button', { name: /^Все/ })).toContainText('3')
  await patchStore(page, 'notificationSettings', { answers: true, transactions: true })
  await expect(items(page)).toHaveCount(5)
  await box.locator('[data-filter=posts]').click()
  await items(page)
    .getByRole('button', { name: /опубликовал/ })
    .click()
  await expect(page.getByRole('dialog', { name: 'Пост', exact: true })).toContainText(
    'Утренняя прогулка'
  )
  await page.keyboard.press('Escape')
  await expect(bell(page)).toHaveAccessibleName('Уведомления')
})

test('Переход в обозреватель Orbit из меню уведомления', async ({ page }) => {
  await setup(page, 390)
  await login(page)
  await open(page, 5)
  await items(page).first().getByRole('button', { name: 'Ещё' }).click()
  await page.getByRole('menuitem', { name: 'В блокчейне' }).click()
  await expect(panel(page)).toHaveCount(0)
  await expect(page).toHaveURL(
    entry === '/' ? /\/explorer\/tx\/[a-f0-9]{64}$/ : /feed\.html#\/explorer\/tx\/[a-f0-9]{64}$/
  )
  await expect(page.getByTestId('transaction')).toBeVisible()
})

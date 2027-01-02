import { test, expect, type Page } from '@playwright/test'
import { patchStore } from './support/orbit-store'
import { useMockNode } from './support/mock-node'

const entry = '/src/designs/orbit/feed.html#/'
const txid = 'b'.repeat(64)
const commentId = 'c'.repeat(64)
const author = 'POrbitStudio111111111111111111111'
const reader = 'POrbitGuest1111111111111111111111'
async function login(page: Page, address = reader) {
  await patchStore(page, 'auth', {
    address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: { name: 'Редактор', reputation: 120, regdate: 1000, comment_unspent: 3 },
  })
}
async function setup(page: Page, feed = false, shark = false, myVal?: number, votes = 2) {
  await page.addInitScript(() => localStorage.setItem('bastyon_locale', 'ru'))
  await useMockNode(page, {
    profiles: [
      { address: author, name: 'Студия' },
      { address: reader, name: 'Редактор', badges: shark ? ['shark'] : [] },
    ],
    posts: [
      {
        address: author,
        txid,
        message: 'Тропа по лесу',
        comments: 1,
        lastComment: commentId,
        scores: votes,
        scoreSum: votes * 4.5,
        myVal,
      },
    ],
    comments: [{ address: author, id: commentId, postid: txid, message: 'Зимний маршрут' }],
  })
  await page.goto(feed ? entry : entry + 'post/' + txid)
  const card = page.locator('.post-card').first()
  await expect(card.getByText('Тропа по лесу').first()).toBeVisible()
  const actions = card.locator('header').getByRole('button', { name: 'Действия', exact: true })
  const dialog = page.getByRole('dialog')
  const select = async (name: string) => {
    await actions.click()
    await page.getByRole('menuitem', { name, exact: true }).click()
  }
  return { card, actions, select, dialog }
}
test('Гость читает оценки и переходит из превью прямо к комментарию', async ({ page }) => {
  const { card, actions, dialog } = await setup(page, true)
  await expect(actions).toHaveCount(0)
  await expect(card.locator('.star svg[fill="currentColor"]')).toHaveCount(0)
  await expect(card.locator('.count .average')).toHaveText('4,5')
  await expect(card.getByRole('button', { name: 'Поставить 5 из 5' })).toBeDisabled()
  await card.getByRole('button', { name: /Кто оценил/ }).click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await card.getByRole('link', { name: /Зимний маршрут/ }).click()
  await expect(page).toHaveURL(new RegExp('commentid=' + commentId))
  await expect(page.locator('[data-comment-id]')).toContainText('Зимний маршрут')
})
test('Оценка с клавиатуры, изменение, отмена и запрет для автора', async ({ page }) => {
  const { card } = await setup(page)
  await login(page)
  const star = (n: number) => card.getByRole('button', { name: 'Поставить ' + n + ' из 5' })
  const filled = card.locator('.star svg[fill="currentColor"]')
  await expect(filled).toHaveCount(0)
  await star(1).press('End')
  await expect(star(5)).toBeFocused()
  await expect(filled).toHaveCount(0)
  await expect(card.locator('.star.preview')).toHaveCount(5)
  await expect(page.getByTestId('rating-undo')).toHaveCount(0)
  await star(5).press('Enter')
  await expect(star(5)).toHaveAttribute('aria-pressed', 'true')
  await expect(filled).toHaveCount(5)
  await star(4).click()
  await expect(filled).toHaveCount(4)
  await expect(star(4)).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('rating-undo').click()
  await expect(star(4)).toHaveAttribute('aria-pressed', 'false')
  await expect(filled).toHaveCount(0)
  await login(page, author)
  await expect(star(5)).toBeDisabled()
  await expect(filled).toHaveCount(0)
})
test('Звёзды показывают личную оценку, отдельно видны средний балл и число голосов', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 })
  const { card } = await setup(page, true, false, 4)
  await login(page)
  const group = card.getByRole('group', { name: /Ваша оценка 4 из 5/ })
  await expect(group.locator('.star svg[fill="currentColor"]')).toHaveCount(4)
  await expect(group.locator('.star').nth(3)).toHaveAttribute('aria-pressed', 'true')
  await expect(group.locator('.star').last()).toBeDisabled()
  await expect(group.locator('.star').last().locator('svg')).toHaveAttribute('fill', 'none')
  const summary = group.getByRole('button', { name: 'Кто оценил: 2 оценки' })
  await expect(summary).toHaveAttribute('title', 'Средняя оценка 4,5 из 5')
  await expect(summary).toContainText('4,5')
  await expect(summary).toContainText('(2)')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})
test('На узком экране действия под постом остаются вместе при большом числе оценок', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  const { card } = await setup(page, true, false, undefined, 12340)
  await login(page)
  await expect(card.locator('.star').first()).toBeEnabled()
  const footer = card.locator('footer').filter({ has: page.locator('.star') })
  const share = footer.getByRole('button', { name: 'Поделиться', exact: true })
  await expect(share).toBeVisible()
  const comments = footer.getByRole('link')
  const bounds = await share.boundingBox()
  expect(Math.abs(bounds!.y - (await comments.boundingBox())!.y)).toBeLessThan(2)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('Личные списки, синхронная закладка, закрытие при смене пользователя', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  const { select, dialog, card } = await setup(page)
  await login(page)
  await select('В коллекцию')
  await dialog.getByRole('checkbox', { name: 'Избранное' }).check()
  await expect(card.getByTestId('post-bookmark')).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('button', { name: /Новый список/ }).click()
  await dialog.getByRole('textbox').fill('Для чтения')
  await dialog.getByRole('button', { name: 'Создать' }).click()
  await expect(dialog.getByRole('checkbox', { name: /Для чтения/ })).toBeChecked()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await login(page, author)
  await expect(dialog).toHaveCount(0)
  await select('В коллекцию')
  await expect(dialog.getByRole('checkbox', { name: 'Избранное' })).not.toBeChecked()
  await expect(dialog.getByText('Для чтения')).toHaveCount(0)
  await dialog.getByRole('button', { name: /Новый список/ }).click()
  await dialog.getByRole('textbox').fill('Еще почитать')
  await dialog.getByRole('button', { name: 'Развернуть' }).click()
  await expect(page.getByTestId('collection-caption')).toHaveValue('Еще почитать')
  await expect(page.getByTestId('selected-items').locator('li')).toHaveCount(1)
})
test('Права на жалобу и отмена блокировки', async ({ page }) => {
  const { select, dialog } = await setup(page)
  await login(page)
  await select('Пожаловаться')
  await expect(dialog.getByText(/только аккаунты/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Заблокировать автора' }).click()
  await expect(dialog).toHaveAccessibleName(/Заблокировать пользователя/)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await select('Заблокировать автора')
  await login(page, author)
  await expect(dialog).toHaveCount(0)
})
test('Меню комментария, отправка в чат, чаевые и ограничение жалоб', async ({ page }) => {
  const { dialog, card } = await setup(page, false, true)
  await login(page)
  const menu = page.locator('[data-comment-id]').getByRole('button', { name: 'Действия' })
  await menu.click()
  await expect(page.getByRole('menuitem', { name: /блокчейне/i })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Пожаловаться' }).click()
  await expect(dialog).toHaveAccessibleName('Жалоба на комментарий')
  await dialog.getByRole('radio', { name: 'Спам' }).check()
  await dialog.getByRole('button', { name: 'Отправить жалобу' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Войдите')
  await page.keyboard.press('Escape')
  await menu.click()
  await page.getByRole('menuitem', { name: 'Чаевые' }).click()
  await expect(dialog.getByText(author)).toBeVisible()
  await dialog.getByRole('textbox').fill('-1')
  await expect(dialog.getByRole('button', { name: /Отправить/ })).toBeDisabled()
  await page.keyboard.press('Escape')
  await menu.click()
  await page.getByRole('menuitem', { name: 'Отправить в чат' }).click()
  await expect(dialog.getByText('Зимний маршрут')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Отправить' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await card.getByRole('button', { name: 'Поделиться', exact: true }).click()
  await dialog.getByRole('button', { name: 'Отправить в чат' }).click()
  await expect(dialog.getByRole('searchbox')).toBeVisible()
})
test('Репост сохраняет введенный текст при отказе, удаление своего требует подтверждения', async ({
  page,
}) => {
  const { select, dialog, actions } = await setup(page)
  await login(page)
  await select('Репост')
  await dialog.getByRole('textbox').fill('Заметка')
  await dialog.getByRole('button', { name: 'Репостнуть' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Нужна авторизация')
  await expect(dialog.getByRole('textbox')).toHaveValue('Заметка')
  await login(page, author)
  await expect(dialog).toHaveCount(0)
  await actions.click()
  await expect(page.getByRole('menuitem', { name: 'Пожаловаться' })).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: 'Закрепить в профиле' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Удалить' }).click()
  await expect(dialog).toHaveAccessibleName('Удалить этот пост?')
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(page.getByText('Войдите, чтобы удалить пост')).toBeVisible()
  await expect(actions).toBeVisible()
})

// Подменяем только отправителей в тестовом браузере. Все данные синтетические.
test('Репост указывает на исходную публикацию, двойное нажатие отправляет один раз', async ({
  page,
}) => {
  await page.route(/\/features\/posts\/post-sender\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export async function sendPost(data) {
   window.testPosts = [...(window.testPosts || []),data]
   await new Promise(done=>setTimeout(done,150))
   return 'e'.repeat(64)
 }`,
    })
  )
  const { select, dialog } = await setup(page)
  await login(page)
  await select('Репост')
  await dialog.getByRole('textbox').fill('Лесная прогулка')
  await dialog.getByRole('button', { name: 'Репостнуть' }).evaluate((el) => {
    ;(el as HTMLElement).click()
    ;(el as HTMLElement).click()
  })
  await expect(dialog).toHaveCount(0)
  expect(
    await page.evaluate(() => (window as unknown as { testPosts: unknown[] }).testPosts)
  ).toEqual([
    expect.objectContaining({ txidRepost: txid, message: 'Лесная прогулка', language: 'ru' }),
  ])
})
test('Автор может закрепить пост, открепить и удалить из окна чтения и ленты', async ({ page }) => {
  await page.route(/\/features\/posts\/card\/post-deleter\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: 'export async function deletePost(id){return id}',
    })
  )
  await page.route(/\/blockchain\/core\/actions\/account-settings-action\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: "export async function saveAccountSettings(){return {txid:'e'.repeat(64)}}",
    })
  )
  const { card, dialog } = await setup(page, true)
  await login(page, author)
  await card.getByRole('link', { name: 'Открыть пост', exact: true }).click()
  const actions = dialog.locator('.post-card header').getByRole('button', { name: 'Действия' })
  await actions.click()
  await page.getByRole('menuitem', { name: 'Закрепить в профиле' }).click()
  await actions.click()
  await page.getByRole('menuitem', { name: 'Открепить' }).click()
  await actions.click()
  await expect(page.getByRole('menuitem', { name: 'Закрепить в профиле' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Удалить' }).click()
  await page
    .getByRole('dialog', { name: 'Удалить этот пост?' })
    .getByRole('button', { name: 'Удалить', exact: true })
    .click()
  await expect(page.getByText('Тропа по лесу')).toHaveCount(0)
})

test('Подпись и ссылка на комментарий уходят в выбранную беседу один раз', async ({ page }) => {
  await page.route('**/_matrix/**', (route) => route.abort())
  const { dialog } = await setup(page)
  await login(page)
  await page.locator('[data-comment-id]').getByRole('button', { name: 'Действия' }).click()
  await page.getByRole('menuitem', { name: 'Отправить в чат' }).click()
  await expect(dialog.getByRole('searchbox')).toBeVisible()
  const calls: string[][] = []
  await page.exposeFunction('captureShare', (id: string, text: string) => calls.push([id, text]))
  await page.evaluate(() => {
    const root = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
      }
    }
    const messenger = root.__vue_app__.config.globalProperties.$pinia._s.get('messenger')!
    messenger.sendMessage = (window as unknown as { captureShare: unknown }).captureShare
  })
  await patchStore(page, 'messenger-ui', {
    dialogs: [
      { id: '!first:example.test', partner: { id: 'first', name: 'Поход' }, unreadCount: 0 },
      { id: '!second:example.test', partner: { id: 'second', name: 'Маршрут' }, unreadCount: 0 },
      {
        id: '!third:example.test',
        partner: { id: 'third', name: 'Входящее' },
        invite: true,
        unreadCount: 0,
      },
    ],
  })
  await expect(dialog.getByRole('checkbox')).toHaveCount(2)
  await dialog.getByRole('searchbox').fill('пох')
  await dialog.getByRole('checkbox', { name: 'Поход' }).check()
  await dialog.getByRole('textbox').fill('Посмотри')
  await dialog.getByRole('button', { name: 'Отправить' }).click()
  await expect
    .poll(() => calls)
    .toEqual([
      [
        '!first:example.test',
        'Посмотри\nhttps://bastyon.com/post?s=' + txid + '&commentid=' + commentId,
      ],
    ])
})

test('Уведомление после отправки поста открывает выбранную группу из ленты', async ({ page }) => {
  const { card, dialog } = await setup(page, true)
  await login(page)
  const id = '!travel:test'
  await patchStore(page, 'messenger-ui', {
    dialogsLoadedOnce: true,
    dialogs: [
      {
        id,
        partner: { id: '@travel:test', name: 'Клуб путешествий' },
        group: { memberCount: 12, previewIds: [] },
        unreadCount: 0,
      },
    ],
  })
  await page.evaluate(() => {
    const app = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
      }
    }
    const stores = app.__vue_app__.config.globalProperties.$pinia._s
    stores.get('messenger')!.sendMessage = async () => {}
    stores.get('messenger-chat')!.loadMessages = async () => {}
  })
  await card.getByRole('button', { name: 'Поделиться', exact: true }).click()
  await dialog.getByRole('button', { name: 'Отправить в чат' }).click()
  await dialog.getByRole('checkbox', { name: 'Клуб путешествий' }).check()
  await dialog.getByRole('button', { name: 'Отправить', exact: true }).click()
  const notice = page.getByRole('button', { name: /Отправлено: Клуб путешествий/ })
  await expect(page.getByTestId('orbit-messenger')).toHaveCount(0)
  await notice.getByText('Нажмите, чтобы открыть чат').click()
  await expect(page.getByTestId('chat-room')).toBeVisible()
  await expect(page.getByTestId('orbit-messenger')).toContainText('Клуб путешествий')
  await expect(notice).toHaveCount(0)
})

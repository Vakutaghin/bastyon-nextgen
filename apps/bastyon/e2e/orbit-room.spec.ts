import { test, expect } from '@playwright/test'
import { patchStore } from './support/orbit-store'
import { start, rows, win, list } from './support/orbit-messenger'
import { ALICE, ME } from './support/mock-album'
import { useMockNode } from './support/mock-node'

test.use({ locale: 'ru-RU' })
import { id, input, history, row, event, entry, message, seed, thread } from './support/orbit-room'
test('Значок в шапке открывает полный экран и разворачивает виджет с черновиком', async ({
  page,
}) => {
  await seed(page)
  const chats = page.getByRole('banner').getByRole('button', { name: /^Чаты/ })
  const close = win(page).getByRole('button', { name: 'Закрыть', exact: true })
  await expect(win(page)).toHaveAttribute('role', 'region')
  await row(page).click()
  await input(page).fill('Черновик')
  await chats.click()
  await expect(win(page)).toHaveAttribute('data-split', 'true')
  await expect(list(page)).toBeVisible()
  await expect(input(page)).toHaveValue('Черновик')
  await close.click()
  await chats.click()
  await expect(win(page)).toHaveAttribute('role', 'dialog')
  await expect(win(page)).toHaveAttribute('data-split', 'true')
  await win(page).getByRole('button', { name: 'Свернуть' }).click()
  await expect(win(page)).toHaveAttribute('role', 'region')
  await close.click()
  await page.getByTestId('chat-launcher').click()
  await expect(win(page)).toHaveAttribute('role', 'region')
})

test('Виджет и полный экран. Позиция чтения, догрузка, черновик и отправка', async ({ page }) => {
  await seed(page)
  await row(page).click()
  await expect(event(page, 55)).toBeInViewport()
  await expect(history(page).locator('[data-event]')).toHaveCount(30)
  await history(page).evaluate((el) => {
    el.scrollTop = 0
  })
  const down = win(page).getByRole('button', { name: 'К последним сообщениям' })
  await expect(down).toBeVisible()
  await expect(history(page).locator('[data-event]')).toHaveCount(55)
  // После дорисовки локальных сообщений лента остается на строке 26.
  // Прокручиваем снова до начала для отдельной проверки загрузки с сервера.
  await expect(event(page, 26)).toBeInViewport()
  await expect(page.locator('[data-event="$older"]')).toHaveCount(0)
  const offset = () => event(page, 1).evaluate((el) => el.getBoundingClientRect().top)
  const before = await history(page).evaluate((el) => {
    el.scrollTop = 0
    return el.querySelector('[data-event="$1"]')!.getBoundingClientRect().top
  })
  await expect(page.locator('[data-event="$older"]')).toHaveCount(1)
  await expect.poll(async () => Math.abs((await offset()) - before)).toBeLessThan(3)
  await input(page).fill('Черновик')
  await win(page).getByRole('button', { name: 'Полноэкранный режим' }).click()
  await expect(event(page, 1)).toBeInViewport()
  await expect(input(page)).toHaveValue('Черновик')
  await row(page, 'Ночное небо').click()
  await expect(input(page)).toHaveValue('')
  await row(page).click()
  await expect(input(page)).toHaveValue('Черновик')
  await expect(event(page, 1)).toBeInViewport()
  await down.click()
  await expect(event(page, 55)).toBeInViewport()
  await input(page).fill('Встречаемся у парка')
  await input(page).press('Shift+Enter')
  await input(page).pressSequentially('09:00')
  await input(page).press('Enter')
  await expect(page.locator('[data-event="$sent"]')).toContainText('09:00')
  await expect(input(page)).toHaveValue('')
  await expect(page.locator('[data-event="$sent"]')).toBeInViewport()
  await win(page).getByRole('button', { name: 'Свернуть' }).click()
  await expect(page.locator('[data-event="$sent"]')).toBeInViewport()
})
test('Телефон. Прокрутка у начала запрашивает одну страницу за раз и останавливается в начале истории', async ({
  page,
}) => {
  await seed(page, 390)
  await patchStore(page, 'messenger-chat', { messages: { [id]: thread.slice(-30) } })
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  let calls = 0
  await page.exposeFunction('loadOlderPage', async () => {
    calls++
    if (calls === 1) await pending
  })
  await row(page).click()
  await expect(event(page, 55)).toBeInViewport()
  const scrollTo = (top: number) =>
    history(page).evaluate((el, y) => {
      el.scrollTop = y
    }, top)
  await scrollTo(120)
  await expect.poll(() => calls).toBe(1)
  await scrollTo(0)
  await expect(event(page, 26)).toBeInViewport()
  release()
  await expect(page.locator('[data-event="$older"]')).toHaveCount(1)
  await expect(event(page, 26)).toBeInViewport()
  expect(calls).toBe(1)
  await patchStore(page, 'messenger-chat', { history: { [id]: { reachedStart: true } } })
  await scrollTo(0)
  await expect(page.getByTestId('chat-older')).toHaveCount(0)
  await expect(page.locator('[data-event="$older"]')).toBeInViewport()
  expect(calls).toBe(1)
})

test('Короткая история подгружается без прокрутки и не запрашивается по кругу', async ({
  page,
}) => {
  await seed(page)
  await patchStore(page, 'messenger-chat', { messages: { [id]: [message(55)] } })
  let calls = 0
  await page.exposeFunction('loadOlderPage', () => {
    calls++
    return false
  })
  await row(page).click()
  await expect.poll(() => calls).toBe(1)
  const more = page.getByTestId('chat-older')
  await expect(more).toBeVisible()
  await win(page).getByRole('button', { name: 'Полноэкранный режим' }).click()
  await expect(win(page)).toHaveAttribute('data-split', 'true')
  expect(calls).toBe(1)
  await more.click()
  await expect.poll(() => calls).toBe(2)
})

test('Телефон. Запрос, переход к сообщению, возврат, восстановление прокрутки', async ({
  page,
}) => {
  await seed(page, 320)
  const search = page.getByTestId('chat-search-input')
  await search.fill('маяке')
  await page.getByTestId('chat-search-message').click()
  await expect(event(page, 5)).toHaveAttribute('data-highlight', 'true')
  await expect(event(page, 5)).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(search).toHaveValue('маяке')
  await search.fill('')
  await row(page).click()
  await expect(event(page, 5)).toBeInViewport()
  await expect(event(page, 55)).toHaveCount(0)
  await win(page).getByRole('button', { name: 'К последним сообщениям' }).click()
  await expect(event(page, 55)).toBeInViewport()
  expect(await win(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})
test('Закрытие окна во время загрузки сбрасывает активный чат', async ({ page }) => {
  await start(page)
  await row(page).click()
  await expect(history(page)).toContainText('Загрузка сообщений')
  await win(page).getByRole('button', { name: 'Закрыть', exact: true }).click()
  await expect(win(page)).toHaveCount(0)
  await page.getByTestId('chat-launcher').click()
  await expect(rows(page).first()).toBeVisible()
  await expect(input(page)).toHaveCount(0)
  await row(page).click()
  await patchStore(page, 'auth', { address: ME.address, userProfile: ME, accountEpoch: 2 })
  await expect(win(page)).toHaveCount(0)
  await page.getByTestId('chat-launcher').click()
  await expect(input(page)).toHaveCount(0)
})
test('Профиль, старая ссылка и меню поста открывают чат без пустого приглашения. Нет ключей - текст остается', async ({
  page,
}) => {
  await useMockNode(page, {
    profiles: [ALICE, ME],
    posts: [
      {
        txid: 'a'.repeat(64),
        address: ME.address,
        caption: 'Поездка',
        message: 'Утро на море',
        ago: 50,
      },
    ],
    comments: [],
  })
  await page.goto(entry + ME.address + '?chat=1')
  await expect(page.getByTestId('profile-bio')).toBeVisible({ timeout: 30000 })
  await patchStore(page, 'auth', {
    address: ALICE.address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: ALICE,
  })
  await expect(input(page)).toBeVisible({ timeout: 15000 })
  await expect(page).toHaveURL(entry + ME.address)
  await expect(win(page)).toContainText('Напишите первое сообщение')
  await input(page).fill('Уточним маршрут?')
  await win(page).getByRole('button', { name: 'Отправить сообщение' }).click()
  await expect(input(page)).toBeEnabled()
  await expect(input(page)).toHaveValue('Уточним маршрут?')
  await page.keyboard.press('Escape')
  await expect(rows(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Начать чат' }).click()
  await expect(input(page)).toHaveValue('Уточним маршрут?')
  await win(page).getByRole('button', { name: 'Закрыть', exact: true }).click()
  await page.goto(entry)
  // Такой же пост есть в профиле до завершения перехода по хешу.
  await expect(page.getByRole('heading', { name: 'Лента', exact: true })).toBeVisible()
  await page
    .locator('.post-card')
    .first()
    .getByRole('button', { name: 'Действия', exact: true })
    .first()
    .click()
  await page.getByRole('menuitem', { name: 'Начать чат' }).click()
  await expect(input(page)).toHaveValue('Уточним маршрут?')
  await expect(page).toHaveURL(entry)
})

test('Приглашение без имени отправителя остается доступно. История открывается после принятия', async ({
  page,
}) => {
  await seed(page, 390)
  const invitation = {
    id: '!pending:test',
    partner: { id: '!pending:test', name: 'Клуб' },
    unreadCount: 1,
  }
  await patchStore(page, 'messenger-ui', { dialogs: [{ ...invitation, invite: { by: '' } }] })
  await row(page, 'Клуб').click()
  await expect(page.getByTestId('invite-accept')).toBeEnabled()
  await expect(input(page)).toHaveCount(0)
  await patchStore(page, 'messenger-ui', { dialogs: [{ ...invitation, unreadCount: 0 }] })
  await expect(input(page)).toBeEnabled()
  await expect(history(page)).toContainText('Сообщений в этом чате нет')
})
test('Старая комната недоступна. После восстановления связи видны история и статус сообщения', async ({
  page,
}) => {
  await seed(page)
  await patchStore(page, 'messenger-chat', {
    history: { [id]: { error: 'room_not_found' } },
    messages: { [id]: [] },
  })
  await row(page).click()
  await expect(history(page).getByRole('alert')).toContainText(
    'Сервер чатов не нашёл эту переписку'
  )
  await expect(input(page)).toBeDisabled()
  await patchStore(page, 'messenger-chat', {
    history: { [id]: { error: null, reachedStart: true } },
    messages: { [id]: [{ ...message(3), status: 'failed' }] },
  })
  await expect(input(page)).toBeEnabled()
  await expect(history(page)).toContainText('Не отправлено')
  await expect(history(page).getByRole('button', { name: 'Повторить' })).toBeEnabled()
})

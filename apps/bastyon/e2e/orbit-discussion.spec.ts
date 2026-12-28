import { test, expect, type Page } from '@playwright/test'
import { patchStore } from './support/orbit-store'
import { useMockNode } from './support/mock-node'

const entry = '/src/designs/orbit/feed.html#'
const txid = 'd'.repeat(64)
const author = 'POrbitStudio111111111111111111111'
const reader = 'POrbitGuest1111111111111111111111'
const url = entry + '/post/' + txid
async function setup(page: Page, modal = false) {
  await page.addInitScript(() => localStorage.setItem('bastyon_locale', 'ru'))
  await useMockNode(page, {
    profiles: [
      { address: author, name: 'Студия' },
      { address: reader, name: 'Редактор' },
    ],
    posts: [{ address: author, txid, message: 'Полевые заметки', comments: 3 }],
    comments: [
      { id: 'one', postid: txid, address: author, message: 'Погода в горах', scoreUp: 2 },
      { id: 'two', postid: txid, address: reader, message: 'Текст для правки' },
      {
        id: 'nested',
        postid: txid,
        address: author,
        message: 'Легкий туман',
        parentid: 'one',
        answerid: 'one',
      },
    ],
  })
  await page.goto(modal ? entry + '/' : url)
  if (modal) await page.getByRole('link', { name: 'Открыть пост', exact: true }).first().click()
  const one = page.locator('[data-comment-id=one]')
  const two = page.locator('[data-comment-id=two]')
  await expect(one).toBeVisible()
  await expect(page.locator('textarea')).toHaveCount(0)
  await login(page)
  const field = page.getByPlaceholder(/^Введите комментарий/)
  await expect(field).toBeVisible()
  return { one, two, field }
}
async function login(page: Page) {
  await patchStore(page, 'auth', {
    address: reader,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: { name: 'Редактор', comment_unspent: 2, comment_score_unspent: 3 },
  })
}

test('Черновик, упоминания, эмодзи, лимит и смена аккаунта', async ({ page }) => {
  const { field } = await setup(page)
  await field.fill('@Ст')
  await expect(page.locator('.mentions')).toBeInViewport({ ratio: 1 })
  await field.press('Enter')
  await expect(field).toHaveValue('@Студия ')
  await page.reload()
  await expect(page.locator('[data-comment-id=one]')).toBeVisible()
  await login(page)
  await expect(field).toHaveValue('@Студия ')
  await field.press('End')
  await page.getByRole('button', { name: 'Эмодзи' }).click()
  const emoji = page.getByTestId('emoji-grid').getByRole('button').first()
  const symbol = await emoji.innerText()
  await emoji.click()
  await expect(field).toHaveValue('@Студия ' + symbol)
  await field.fill('я'.repeat(915))
  await expect(field).toHaveAttribute('aria-invalid', 'false')
  await expect(page.getByRole('button', { name: 'Отправить', exact: true })).toBeEnabled()
  await field.fill('я'.repeat(916))
  await expect(page.getByText(/Превышено на/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Отправить', exact: true })).toBeDisabled()
  await patchStore(page, 'auth', { address: author })
  await expect(field).toHaveValue('')
  await patchStore(page, 'auth', { address: reader })
  await expect(field).toHaveValue('я'.repeat(916))
})

test('Ответ в ветке и отмена в окне чтения сохраняют текст к посту', async ({ page }) => {
  const { one, field } = await setup(page, true)
  await field.fill('К посту')
  await page.getByRole('button', { name: 'Ответы (1)' }).click()
  const nested = page.locator('[data-comment-id=nested]')
  await nested.getByRole('button', { name: 'Действия', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Ответить автору' }).click()
  const reply = nested.locator('textarea')
  await expect(reply).toHaveValue('@Студия, ')
  await expect(reply).toBeFocused()
  await reply.fill('К ответу')
  await one.getByRole('button', { name: 'Ответить', exact: true }).click()
  const confirm = page.getByRole('dialog', { name: 'Отменить изменения?' })
  await confirm.getByText('Нет', { exact: true }).click()
  await expect(reply).toHaveValue('К ответу')
  await nested.getByRole('button', { name: 'Отменить', exact: true }).click()
  await confirm.getByText('Да, отменить').click()
  await expect(field).toHaveValue('К посту')
})

test('Правка, удаление, ограничения и откат при отсутствии ключа', async ({ page }) => {
  const { one, two } = await setup(page)
  await one.getByRole('button', { name: 'Действия', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: 'Редактировать' })).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: 'Удалить' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  const menu = two.getByRole('button', { name: 'Действия', exact: true })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Редактировать' }).click()
  const edit = two.locator('textarea')
  await expect(edit).toHaveValue('Текст для правки')
  await edit.fill('Исправленный текст')
  await two.getByRole('button', { name: 'Сохранить' }).click()
  await expect(
    page
      .locator('div[data-kind=error]')
      .filter({ hasText: 'Нужна авторизация для отправки' })
      .first()
  ).toBeVisible()
  await expect(edit).toHaveValue('Исправленный текст')
  await two.getByText('Отмена', { exact: true }).click()
  await page.getByRole('dialog').getByText('Да, отменить').click()
  await expect(two).toContainText('Текст для правки')
  await menu.click()
  await page.getByRole('menuitem', { name: 'Удалить' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(page.getByText(/Нужна авторизация для удаления/).first()).toBeVisible()
  await expect(two).toContainText('Текст для правки')
  await expect(two.getByRole('button', { name: /^Нравится/ })).toBeDisabled()
  await one.getByRole('button', { name: 'Нравится: 2' }).click()
  await expect(page.getByText(/Нужна авторизация для оценки/).first()).toBeVisible()
  await expect(one.getByRole('button', { name: 'Нравится: 2' })).toBeEnabled()
})

test('Вложение на телефоне, удаление, отказ и повтор без второй загрузки', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  let uploads = 0
  const bytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  )
  await page.route('https://pocketnet.app:8092/up', (route) =>
    route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { data: { ident: 'file-' + ++uploads + '.png' } },
    })
  )
  await page.route('https://pocketnet.app:8092/i/**', (route) =>
    route.fulfill({ body: bytes, contentType: 'image/png' })
  )
  const { field } = await setup(page)
  const file = { name: 'image.png', mimeType: 'image/png', buffer: bytes }
  const input = page.locator('form input[type=file]')
  await input.setInputFiles(file)
  await page.getByRole('button', { name: 'Убрать картинку' }).click()
  await input.setInputFiles(file)
  const send = page.getByRole('button', { name: 'Отправить', exact: true })
  await expect(send).toBeEnabled()
  await field.fill('Картинка')
  await field.press('Control+Enter')
  await expect(page.getByText(/Нужна авторизация для отправки/).first()).toBeVisible()
  await expect(field).toHaveValue('Картинка')
  await send.click()
  await expect(page.getByAltText('Картинка к комментарию')).toHaveAttribute('src', /file-1.png/)
  expect(uploads).toBe(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})

// Тестовые реализации только в браузере Playwright. Ключей и подписей нет.
async function simulateTransactions(page: Page) {
  await page.route(
    /\/features\/posts\/comments\/comment-(sender|scoring|deleter)\.ts(\?.*)?$/,
    (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `
    export async function sendNewComment(...args) {
      window.lastComment = args
      return window.sendCommentResult ? window.sendCommentResult() : 'sent'
    }
    export async function sendComment(){return 'edited'}
    export async function sendCommentScore(){return 'scored'}
    export async function deleteComment(){return 'deleted'}
    export async function sendPollVote(){throw new Error('Unexpected vote')}
    `,
      })
  )
}

for (const rejected of [false, true]) {
  test(`Следующий ответ можно писать до завершения отправки (${rejected ? 'отказ' : 'успех'})`, async ({
    page,
  }) => {
    let finish!: () => void
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    let attempts = 0
    await page.exposeFunction('sendCommentResult', async () => {
      if (++attempts === 1) {
        await pending
        if (rejected) throw new Error('offline')
        return 'first'
      }
      return 'second'
    })
    await simulateTransactions(page)
    const { one, two, field } = await setup(page)
    await one.getByRole('button', { name: 'Ответить', exact: true }).click()
    await one.locator('textarea').fill('Первый ответ')
    await one.getByRole('button', { name: 'Отправить' }).click()
    await expect.poll(() => attempts).toBe(1)
    await expect(field).toBeEditable()
    await field.fill('Черновик к посту')
    await two.getByRole('button', { name: 'Действия', exact: true }).click()
    await expect(page.getByRole('menuitem', { name: 'Ответить автору' })).toBeEnabled()
    await page.keyboard.press('Escape')
    await two.getByRole('button', { name: 'Ответить', exact: true }).click()
    const reply = two.locator('textarea')
    await reply.fill('Второй ответ')
    const send = two.getByRole('button', { name: 'Отправить' })
    await expect(send).toBeDisabled()
    await reply.press('Control+Enter')
    await expect(reply).toHaveValue('Второй ответ')
    expect(attempts).toBe(1)

    finish()
    await expect(send).toBeEnabled()
    await expect(reply).toHaveValue('Второй ответ')
    await send.click()
    await expect(page.locator('[data-comment-id=second]')).toContainText('Второй ответ')
    await expect(field).toHaveValue('Черновик к посту')
    expect(attempts).toBe(2)
  })
}

test('Ответ на ответ, статус ожидания и возвращение к корневому черновику', async ({ page }) => {
  await simulateTransactions(page)
  const { field } = await setup(page)
  await field.fill('Для публикации')
  await page.getByRole('button', { name: 'Ответы (1)' }).click()
  const nested = page.locator('[data-comment-id=nested]')
  await nested.getByRole('button', { name: 'Ответить', exact: true }).click()
  await nested.locator('textarea').fill('Увидимся на вершине')
  await nested.getByRole('button', { name: 'Отправить' }).click()
  const sent = page.locator('[data-comment-id=sent]')
  await expect(sent).toContainText('Увидимся на вершине')
  await expect(sent).toContainText('Ожидание')
  await expect(sent.getByRole('button')).toHaveCount(0)
  await expect(field).toHaveValue('Для публикации')
  expect(
    await page.evaluate(() => (window as unknown as { lastComment: string[] }).lastComment)
  ).toEqual([txid, 'one', 'nested', 'Увидимся на вершине', []])
})

test('Успешная отправка к посту, счетчик оценки, правка и удаление', async ({ page }) => {
  await simulateTransactions(page)
  const { field, one, two } = await setup(page)
  await field.fill('Вечер в долине')
  await field.press('Control+Enter')
  await expect(page.locator('[data-comment-id=sent]')).toContainText('Вечер в долине')
  await expect(field).toHaveValue('')
  await one.getByRole('button', { name: 'Нравится: 2' }).click()
  await expect(one.getByRole('button', { name: 'Нравится: 3' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(one.getByRole('button', { name: /^Не нравится/ })).toBeDisabled()
  const menu = two.getByRole('button', { name: 'Действия', exact: true })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Редактировать' }).click()
  await two.locator('textarea').fill('Новое описание')
  await two.getByRole('button', { name: 'Сохранить' }).click()
  await expect(two).toContainText('Новое описание')
  await menu.click()
  await page.getByRole('menuitem', { name: 'Удалить' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(two).toContainText('Комментарий был удалён')
  await expect(two.getByRole('button')).toHaveCount(0)
})

test('Лимиты, предупреждение о дизлайке и смена пользователя во время подтверждения', async ({
  page,
}) => {
  await simulateTransactions(page)
  const { field, one } = await setup(page)
  const down = one.getByRole('button', { name: /^Не нравится/ })
  await patchStore(page, 'auth', {
    userProfile: { comment_unspent: 0, comment_spent: 10, reputation: -1 },
  })
  await expect(field).toHaveCount(0)
  await down.click()
  await expect(page.getByRole('dialog', { name: 'Поставить дизлайк?' })).toBeVisible()
  await patchStore(page, 'auth', { address: author })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(down).toHaveAttribute('aria-pressed', 'false')
})

test('Ответ в закрытой ветке оставляет доступ к старым и новым сообщениям', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 880 })
  await simulateTransactions(page)
  const { one } = await setup(page)
  await one.getByRole('button', { name: 'Ответить', exact: true }).click()
  const send = one.getByRole('button', { name: 'Отправить', exact: true })
  await expect(send).toBeInViewport({ ratio: 1 })
  await expect
    .poll(() =>
      send.evaluate((element) => {
        const rect = element.getBoundingClientRect()
        return element.contains(
          document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
        )
      })
    )
    .toBe(true)
  await one.locator('textarea').fill('Свежая запись')
  await send.click()
  await expect(page.getByText('Легкий туман')).toBeVisible()
  await page.getByRole('button', { name: 'Свернуть ответы' }).click()
  await page.getByRole('button', { name: 'Ответы (2)' }).click()
  await expect(page.getByText('Свежая запись')).toBeVisible()
  await expect(page.getByText('Легкий туман')).toBeVisible()
})

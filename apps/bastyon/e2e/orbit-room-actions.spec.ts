import { test, expect, type Page } from '@playwright/test'
import { seed, row, id, event, input, history } from './support/orbit-room'
import { win } from './support/orbit-messenger'
import { ME } from './support/mock-album'

test.use({ locale: 'ru-RU' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const menu = (page: Page, n: number) => event(page, n).getByTestId('message-actions').click()
const post = 'bastyon://post?s=' + 'a'.repeat(64)
async function enter(page: Page, width = 1440) {
  await seed(page, width)
  await page.evaluate(
    ({ id, post, peer }) => {
      const app = document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
        }
      }
      const stores = app.__vue_app__.config.globalProperties.$pinia._s
      const chat = stores.get('messenger-chat')!
      const store = stores.get('messenger')!
      const messages = (chat.messages as Record<string, Record<string, unknown>[]>)[id]!
      const find = (key: string) => messages.find((m) => m.id === key)!
      Object.assign(find('$55'), { replyTo: { id: '$5' }, text: 'Ответ на вопрос' })
      Object.assign(find('$53'), {
        text: 'https://example.com/a https://example.org/b ' + post,
        encrypted: true,
      })
      Object.assign(find('$52'), {
        text: post + ' https://bastyon.com/collection?c=' + 'c'.repeat(64),
      })
      Object.assign(find('$51'), {
        type: 'file',
        info: { name: 'notes.txt', size: 123 },
        status: 'failed',
      })
      Object.assign(find('$50'), { type: 'audio', info: { duration: 12 }, url: 'blob:synthetic' })
      Object.assign(find('$49'), {
        type: 'transaction',
        info: { transaction: { amount: 1.25, txid: 'b'.repeat(64), message: 'Перевод для теста' } },
      })
      Object.assign(find('$48'), {
        type: 'image',
        url: 'blob:synthetic-image',
        info: { name: 'Тестовая картинка' },
      })
      Object.assign(find('$47'), { type: 'video', url: 'blob:synthetic-video' })
      chat.scanHistory = async () => ({ messages: [], exhausted: true })
      store.canDeleteOthers = () => false
      store.getDirectPartnerAddress = () => peer
      store.replyToMessage = async (chatId: string, text: string, reply: string) =>
        messages.push({
          id: '$answer',
          chatId,
          text,
          senderId: 'me',
          replyTo: { id: reply },
          timestamp: Date.now(),
          status: 'sent',
        })
      store.sendReaction = async (_: string, key: string, emoji: string) =>
        (find(key).reactions = [{ key: emoji, count: 1, my: true }])
      store.editMessage = async (_: string, key: string, value: string) =>
        Object.assign(find(key), { text: value, editedAt: Date.now() })
      store.deleteMessage = async (_: string, key: string) =>
        (find(key).deleted = { by: 'me', at: Date.now() })
      store.retryMessage = async (_: string, key: string) => (find(key).status = 'sent')
      store.sendPkoin = async () => {
        throw new Error('No transactions in this test')
      }
      store.sendAudio = async (room: string) => {
        document.body.dataset.audioRoom = room
      }
      store.sendFile = async (room: string, file: File) => {
        document.body.dataset.file = room + file.name
      }
      store.stageImage = (room: string, file: File) => async () => {
        document.body.dataset.photo = room + file.name
      }
    },
    { id, post, peer: ME.address }
  )
  await row(page).click()
  await expect(event(page, 55)).toBeInViewport()
}
test('Цитата, возврат, ответ, реакция и выделение на телефоне', async ({ page }) => {
  await enter(page, 390)
  await event(page, 55).getByTestId('reply-quote').click()
  await expect(event(page, 5)).toBeInViewport()
  await button(page, 'Вернуться к ответу').click()
  await expect(event(page, 55)).toBeInViewport()
  await menu(page, 55)
  await expect(
    page
      .getByRole('dialog', { name: /Действия с сообщением|Удалить сообщение/ })
      .getByRole('button', { name: 'Удалить', exact: true })
  ).toHaveCount(0)
  await page.locator('.reactions button').first().click()
  await expect(event(page, 55).locator('.pills button')).toHaveAttribute('aria-pressed', 'true')
  await menu(page, 55)
  await button(page, 'Ответить').click()
  await input(page).fill('Тестовый ответ')
  await button(page, 'Отправить сообщение').click()
  await expect(page.locator('[data-event="$answer"]').getByTestId('reply-quote')).toContainText(
    'Ответ на вопрос'
  )
  await menu(page, 54)
  await button(page, 'Выбрать').click()
  const bar = page.getByTestId('selection-bar')
  await expect(bar.getByRole('button', { name: 'Удалить' })).toHaveCount(1)
  await event(page, 55).getByRole('checkbox').click()
  await expect(bar).toContainText('2 сообщения')
  await expect(bar.getByRole('button', { name: 'Удалить' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(input(page)).toBeVisible()
})
test('Правка и подтверждение удаления в полном окне', async ({ page }) => {
  await enter(page)
  await button(page, 'Полноэкранный режим').click()
  await input(page).fill('Черновик')
  await menu(page, 54)
  await button(page, 'Редактировать').click()
  await page.getByRole('textbox', { name: 'Редактировать' }).fill('Исправленный текст')
  await button(page, 'Сохранить').click()
  await expect(event(page, 54)).toContainText('Исправленный текст')
  await expect(input(page)).toHaveValue('Черновик')
  await menu(page, 54)
  await page
    .getByRole('dialog', { name: /Действия с сообщением|Удалить сообщение/ })
    .getByRole('button', { name: 'Удалить', exact: true })
    .click()
  await button(page, 'Отмена').click()
  await expect(event(page, 54)).toContainText('Исправленный текст')
  await menu(page, 54)
  await page
    .getByRole('dialog', { name: /Действия с сообщением|Удалить сообщение/ })
    .getByRole('button', { name: 'Удалить', exact: true })
    .click()
  await page
    .getByRole('dialog', { name: /Удалить сообщение/ })
    .getByRole('button', { name: 'Удалить', exact: true })
    .click()
  await expect(event(page, 54)).not.toContainText('Исправленный текст')
})
test('Поиск в комнате, переход по дате и сохранение выбранного при загрузке', async ({ page }) => {
  await enter(page, 320)
  await page.getByTestId('room-search-toggle').click()
  await page.getByTestId('chat-search').fill('маяке')
  await expect(event(page, 5)).toBeInViewport()
  await expect(event(page, 5)).toHaveAttribute('data-highlight', 'true')
  await page.getByTestId('chat-older').click()
  await expect(event(page, 5)).toBeInViewport()
  await expect(event(page, 5)).toHaveAttribute('data-highlight', 'true')
  await page.getByTestId('chat-search').fill('термос')
  await expect(page.getByTestId('chat-search-count')).toContainText('1 из')
  await page.getByTestId('chat-search-older').click()
  await expect(page.getByTestId('chat-search-count')).toContainText('2 из')
  await page.getByTestId('chat-date-jump').fill('2020-03-01')
  await expect(page.locator('[data-event="$older"]')).toBeInViewport()
  expect(await win(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})
test('Исходные ссылки остаются, дополнительные карточки открываются по запросу', async ({
  page,
}) => {
  await enter(page)
  const secret = event(page, 53)
  await expect(secret.locator('.copy a')).toHaveCount(3)
  await expect(secret.locator('.copy a').first()).toHaveText('https://example.com/a')
  await expect(secret.locator('.copy a').first()).toHaveAttribute('draggable', 'false')
  await expect(secret.getByTestId('link-preview-card')).toHaveCount(0)
  await expect(secret.locator('.embed')).toHaveCount(1)
  await expect(secret.locator('button[aria-expanded]')).toHaveCount(0)
  const msg = event(page, 52)
  await expect(msg.locator('.copy a')).toHaveCount(2)
  await expect(msg.locator('.embed')).toHaveCount(1)
  await msg.locator('button[aria-expanded=false]').click()
  await expect(msg.locator('.embed')).toHaveCount(2)
  await msg.locator('button[aria-expanded=true]').click()
  await expect(msg.locator('.embed')).toHaveCount(1)
})
test('Вложения, повтор, файл без сжатия и перевод с проверкой суммы', async ({ page }) => {
  await enter(page, 390)
  await expect(event(page, 49)).toContainText('Перевод для теста')
  await expect(event(page, 50).getByTestId('audio-message')).toBeVisible()
  await expect(event(page, 47).getByRole('button', { name: 'Воспроизвести' })).toBeVisible()
  await event(page, 51).locator('.failed button').first().click()
  await expect(event(page, 51).locator('.failed')).toHaveCount(0)
  for (const [name, key] of [
    ['Файл', 'file'],
    ['Фото', 'photo'],
  ] as const) {
    await button(page, 'Прикрепить').click()
    const [picker] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('menuitem', { name, exact: true }).click(),
    ])
    await picker.setFiles('e2e/fixtures/test-video.jpg')
    await expect(page.locator('body')).toHaveAttribute('data-' + key, id + 'test-video.jpg')
  }
  await button(page, 'Прикрепить').click()
  await page.getByRole('menuitem', { name: 'Отправить PKOIN' }).click()
  const form = page.getByRole('dialog', { name: 'Отправить PKOIN' })
  await expect(form).toContainText(ME.address)
  const value = form.locator('input')
  await value.fill('1.2.3')
  await expect(button(page, 'Отправить PKOIN')).toBeDisabled()
  await value.fill('0,25')
  await expect(button(page, 'Отправить PKOIN')).toBeEnabled()
  await button(page, 'Отмена').click()
  expect(await history(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(
    1
  )
})
test('Голосовое без реального микрофона. Отмена, остановка потока и отправка в свою комнату', async ({
  page,
}) => {
  await enter(page)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => ({
          getTracks: () => [
            {
              stop() {
                document.body.dataset.stopped = 'yes'
              },
            },
          ],
        }),
      },
    })
    Object.assign(window, {
      MediaRecorder: class {
        static isTypeSupported() {
          return true
        }
        state = 'recording'
        onstop?: () => void
        ondataavailable?: (e: { data: Blob }) => void
        start() {}
        stop() {
          this.ondataavailable?.({ data: new Blob(['silent']) })
          this.onstop?.()
        }
      },
    })
  })
  const mic = button(page, 'Записать голосовое сообщение')
  await mic.press('Enter')
  await expect(page.getByTestId('voice-timer')).toHaveAttribute('data-live', 'true')
  await button(page, 'Отмена').click()
  await expect(page.locator('body')).toHaveAttribute('data-stopped', 'yes')
  await expect(page.locator('body')).not.toHaveAttribute('data-audio-room', id)
  await mic.press('Enter')
  await expect(page.getByTestId('voice-timer')).toHaveAttribute('data-live', 'true')
  await page.waitForTimeout(350)
  await button(page, 'Отправить голосовое сообщение').click()
  await expect(page.locator('body')).toHaveAttribute('data-audio-room', id)
})

test('Выделение текста от края пузыря не включает выбор сообщений', async ({ page }) => {
  await seed(page)
  await row(page).click()
  const first = event(page, 54).locator('.copy')
  const last = event(page, 55).locator('.copy')
  await expect(last).toBeInViewport()
  await page.evaluate(() => document.fonts.ready)
  const drag = async (offset: number) => {
    const a = (await first.boundingBox())!
    const b = (await last.boundingBox())!
    await page.mouse.move(a.x + offset, a.y + a.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 })
    await page.mouse.up()
  }
  const bar = page.getByTestId('selection-bar')
  // Start on the inner padding just before the first character and cross a row boundary.
  await drag(-4)
  await expect(bar).toHaveCount(0)
  await expect(input(page)).toBeVisible()
  const text = await page.evaluate(() => window.getSelection()?.toString())
  expect(text).toContain('Как тебе идея?')
  expect(text).toContain('Да, давай')
  await first.click()
  await menu(page, 53)
  await button(page, 'Выбрать').click()
  await drag(5)
  await expect(bar).toContainText('3 сообщения')
  await page.keyboard.press('Escape')
  await expect(input(page)).toBeVisible()

  await button(page, 'Полноэкранный режим').click()
  await expect(last).toBeInViewport()
  const box = (await first.boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + 1, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, y, { steps: 8 })
  await page.mouse.up()
  await expect(bar).toHaveCount(0)
  const fragment = await page.evaluate(() => window.getSelection()?.toString())
  expect(fragment).toContain('Как')
  expect(fragment).not.toContain('идея')
})

test('Длинная запись в чате - точная перемотка до скачивания файла', async ({ page }) => {
  await seed(page, 360)
  await page.evaluate((room) => {
    const node = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
      }
    }
    const chat = node.__vue_app__.config.globalProperties.$pinia._s.get('messenger-chat')!
    const messages = (chat.messages as Record<string, Record<string, unknown>[]>)[room]!
    Object.assign(messages.at(-1)!, {
      type: 'audio',
      info: { duration: 108000000 },
      url: 'blob:synthetic-book',
    })
  }, id)
  await row(page).click()
  const time = event(page, 55).getByTestId('audio-time')
  await expect(time).toHaveText('30:00:00')
  await time.click()
  const dialog = page.getByRole('dialog', { name: 'Перейти' })
  await dialog.getByRole('textbox').fill('17:42:30')
  await dialog.getByRole('button', { name: 'Перейти' }).click()
  await expect(time).toHaveText('17:42:30')
  expect(await win(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})

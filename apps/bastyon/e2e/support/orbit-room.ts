import type { Page } from '@playwright/test'
import { patchStore } from './orbit-store'
import { start, rows, now } from './orbit-messenger'
const id = '!pilot:test'
const input = (page: Page) => page.getByTestId('chat-input')
const history = (page: Page) => page.getByTestId('chat-history')
const row = (page: Page, name = 'Пилот') =>
  rows(page).filter({ hasText: name }).getByRole('button').first()
const event = (page: Page, n: number) => page.locator('[data-event="$' + n + '"]')
const entry = process.env.E2E_ORBIT_CLIENT === '1' ? '/' : '/src/designs/orbit/feed.html#/'
const message = (n: number) => ({
  id: '$' + n,
  chatId: id,
  senderId: n % 3 === 0 ? 'me' : '@pilot:test',
  status: 'sent',
  timestamp: now - (100 - n) * 60000,
  type: 'text',
  text:
    n === 5
      ? 'Обсудим восход на маяке?'
      : [
          'Да, давай. Я возьму термос.',
          'В субботу обещают ясное небо. Может, поедем за город?',
          'Можно встретиться у парка в девять утра.',
          'Скину маршрут вечером, когда вернусь домой.',
          'Как тебе идея?',
        ][n % 5],
})
const thread = Array.from({ length: 55 }, (_, i) => message(i + 1))
async function seed(page: Page, width = 1440) {
  await start(page, width)
  await patchStore(page, 'messenger-chat', {
    messages: { [id]: thread },
    history: { [id]: { reachedStart: false } },
  })
  await page.evaluate(() => {
    const app = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
      }
    }
    const stores = app.__vue_app__.config.globalProperties.$pinia._s
    const chat = stores.get('messenger-chat')!
    chat.loadMessages = async () => {}
    chat.sendMessage = async (chatId: string, text: string) => {
      const messages = chat.messages as Record<string, unknown[]>
      messages[chatId]!.push({
        id: '$sent',
        chatId,
        text,
        timestamp: Date.now(),
        senderId: 'me',
        type: 'text',
        status: 'sent',
      })
    }
    stores.get('messenger')!.loadMoreMessages = async (chatId: string) => {
      const { loadOlderPage } = window as Window & { loadOlderPage?: () => Promise<boolean | void> }
      if ((await loadOlderPage?.()) === false) return
      const messages = chat.messages as Record<string, unknown[]>
      messages[chatId]!.unshift({
        id: '$older',
        chatId,
        text: 'Старое сообщение',
        senderId: 'me',
        timestamp: Date.now() - 86400000,
        status: 'read',
      })
    }
  })
}
export { id, input, history, row, event, entry, message, thread, seed }

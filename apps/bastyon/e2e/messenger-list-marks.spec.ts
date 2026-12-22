import { test, expect, type Page } from '@playwright/test'
import { patchStore } from './support/orbit-store'
import { useMockNode, type MockNodeData } from './support/mock-node'

/**
 * Галочки в списке чатов у своего последнего сообщения: «…» отправляется,
 * «✓» дошло до сервера, «!» не отправилось; в личном чате без «Вы:», в группе —
 * с ним. Диалоги подставлены в стор, сервер чатов закрыт. «✓✓» по квитанциям
 * нужна настоящая комната — она в matrix-receipts.live.spec.ts.
 */

const MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const ALICE = 'PXXwfNRT7hD6UYeQQMBXSoLsJH4xDdGc4D'
const BOB = 'PR7srzZt4EfcNb3s27grgmiG8aB9vYNV82'
const mx = (address: string) => `@${Buffer.from(address).toString('hex')}:matrix.pocketnet.app`

const DATA: MockNodeData = {
  profiles: [
    { address: ALICE, name: 'alice_ng' },
    { address: BOB, name: 'bob_ng' },
  ],
  posts: [],
  comments: [],
}

const NOW = Date.now()
function dialog(id: string, name: string, last: Record<string, unknown>, extra = {}) {
  return {
    id,
    partner: { id: mx(BOB), name },
    unreadCount: 0,
    lastMessage: {
      id: '$x',
      chatId: id,
      senderId: 'me',
      timestamp: NOW,
      read: true,
      status: 'sent',
      ...last,
    },
    ...extra,
  }
}

const DIALOGS = [
  dialog('!sent:matrix.pocketnet.app', 'Отправленное', { id: '$sent', text: 'дошло' }),
  dialog('!sending:matrix.pocketnet.app', 'Отправляется', { id: '~local', text: 'в пути' }),
  dialog('!failed:matrix.pocketnet.app', 'Не ушло', {
    id: '~bad',
    text: 'ошибка',
    status: 'failed',
  }),
  dialog('!theirs:matrix.pocketnet.app', 'Чужое', {
    id: '$theirs',
    text: 'ответ',
    senderId: mx(BOB),
  }),
  dialog(
    '!group:matrix.pocketnet.app',
    'Группа',
    { id: '$group', text: 'всем привет' },
    {
      unreadCount: 12,
      unreadMentionId: '$earlier',
      group: { memberCount: 3, previewIds: [mx(ALICE), mx(BOB)] },
    }
  ),
]

async function signedInWithDialogs(page: Page): Promise<void> {
  await page.route('**/_matrix/**', (route) => route.abort())
  await useMockNode(page, DATA)
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await page.getByRole('button', { name: 'Войти' }).first().click()
  const auth = page.getByRole('dialog', { name: 'Вход в аккаунт' })
  await auth.locator('input, textarea').first().fill(MNEMONIC)
  await auth.getByRole('button', { name: 'Войти' }).click()
  await expect(auth).toBeHidden({ timeout: 30_000 })
  const launcher = page
    .getByRole('region', { name: 'Сообщения' })
    .getByRole('button', { name: 'Сообщения', exact: true })
  await launcher.click()
  await expect(launcher).toHaveAttribute('aria-expanded', 'true')
  await page.evaluate((dialogs) => {
    type Store = Record<string, (...a: unknown[]) => unknown>
    const app = (
      document.querySelector('#app') as unknown as {
        __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, Store> } } } }
      }
    ).__vue_app__
    const stores = app.config.globalProperties.$pinia._s
    stores.get('messenger-ui')!.setDialogs!(dialogs)
  }, DIALOGS)
}

const row = (page: Page, name: string) => page.getByTestId('chat-row').filter({ hasText: name })

test('из непрочитанных по @ к упоминанию в длинной переписке', async ({ page }) => {
  test.setTimeout(120_000)
  await signedInWithDialogs(page)
  const group = DIALOGS.at(-1)!
  const history = Array.from({ length: 120 }, (_, i) => ({
    ...group.lastMessage,
    id: i === 5 ? '$earlier' : '$message' + i,
    timestamp: NOW - (120 - i) * 60000,
    senderId: mx(BOB),
    text: 'Сообщение ' + i,
  }))
  await patchStore(page, 'messenger-chat', { messages: { [group.id]: history } })
  await page.locator('[data-filter="unread"]').click()
  await expect(page.getByTestId('chat-row')).toHaveCount(1)
  await row(page, 'Группа').getByTestId('chat-mention').click()
  const target = page.locator('[data-message-id="$earlier"]')
  await expect(target.locator('.flash')).toHaveCount(1)
  await expect(target).toBeInViewport()
  await expect(page.getByTestId('jump-back')).toHaveCount(0)
})

test('галочки у своего последнего сообщения в списке чатов', async ({ page }) => {
  test.setTimeout(120_000)
  await signedInWithDialogs(page)

  const badge = row(page, 'Группа').getByTestId('chat-unread')
  await expect(badge.getByTestId('chat-mention')).toHaveAccessibleName('Вас упомянули')
  await expect(badge).toContainText('12')
  const sent = row(page, 'Отправленное')
  await expect(sent.getByTestId('last-mark')).toHaveAttribute('data-mark', '✓', { timeout: 30_000 })
  await expect(sent.getByTestId('last-mark')).toHaveAttribute(
    'title',
    'Отправлено, ещё не прочитано'
  )
  await expect(sent).not.toContainText('Вы:')

  // Ещё не ушло — часы.
  const sending = row(page, 'Отправляется').getByTestId('last-mark')
  await expect(sending).toHaveAttribute('data-mark', '…')
  await expect(sending.locator('svg[data-pending]')).toHaveCount(1)
  await expect(row(page, 'Не ушло').getByTestId('last-mark')).toHaveAttribute(
    'title',
    'Не отправлено'
  )
  await expect(row(page, 'Чужое').getByTestId('last-mark')).toHaveCount(0)

  const group = row(page, 'Группа')
  await expect(group.getByTestId('last-mark')).toHaveAttribute('data-mark', '✓')
  await expect(group).toContainText('Вы: всем привет')
})

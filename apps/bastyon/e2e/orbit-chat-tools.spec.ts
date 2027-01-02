import { chooseOption } from './support/choose-option'
import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { strFromU8, unzipSync } from 'fflate'
import { seed, event, row, id, input } from './support/orbit-room'
import { win, chip, rows, now } from './support/orbit-messenger'
import { patchStore } from './support/orbit-store'
import { ME, ALICE } from './support/mock-album'
import { useMockNode } from './support/mock-node'
import { NOW } from './support/mock-node-rpc'

interface TestStore {
  removeAll?: unknown
  attachmentBlob?: unknown
  sendFile?: unknown
  sendMessage?: unknown
  exportHistory?: unknown
  messages: Record<string, object[]>
  dialogs: Array<{ group?: { unencrypted?: string } }>
}
type TestApp = {
  __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, TestStore> } } } }
}
test.use({ locale: 'ru-RU' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tools = async (page: Page, name: string) => {
  await button(page, 'Действия с чатом').last().click()
  await page.getByRole('menuitem', { name, exact: true }).click()
}
async function fits(page: Page) {
  const dialog = page.getByRole('dialog').last()
  await expect(dialog).toBeVisible()
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
}
test('Фильтр, открытие скрытой беседы без возврата в список и исключение', async ({ page }) => {
  await seed(page, 390)
  const pilot = rows(page).filter({ hasText: 'Пилот' })
  await pilot.getByRole('button', { name: 'Действия с чатом' }).click()
  await page.getByRole('menuitem', { name: 'Убрать в скрытые' }).click()
  const manage = async () => {
    await win(page)
      .getByRole('button', { name: /Скрыт фильтром/ })
      .click()
    await page.getByRole('menuitem', { name: /Скрытые чаты/ }).click()
    await expect(page.getByTestId('screen-manage-row')).toContainText('Пилот')
  }
  await manage()
  await page.getByTestId('screen-manage-open').click()
  await expect(input(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(pilot).toHaveCount(0)
  await manage()
  await page.getByTestId('screen-manage-rules').click()
  await expect(page.getByTestId('screen-person')).toContainText('Пилот')
  await page.getByTestId('screen-person-show').click()
  await page.keyboard.press('Escape')
  await expect(pilot).toHaveCount(1)
})
test('Приватность, порог репутации и два подтверждения удаления архива', async ({ page }) => {
  await seed(page, 320)
  await patchStore(page, 'messenger-archive', {
    ready: true,
    account: ALICE.address,
    stats: { [id]: { count: 3, firstTs: now, lastTs: now } },
  })
  await page.evaluate(() => {
    const archive = (
      document.querySelector('#app') as unknown as TestApp
    ).__vue_app__.config.globalProperties.$pinia._s.get('messenger-archive')!
    archive.removeAll = async () => {
      document.body.dataset.deleted = 'yes'
    }
  })
  await page.getByTestId('chat-settings').click()
  await expect(page.getByTestId('privacy-online')).toBeVisible()
  await fits(page)
  await page.getByTestId('settings-screen').click()
  const toggle = page.getByTestId('screen-reputation').locator('input')
  if (!(await toggle.isChecked())) await toggle.check()
  const value = page.getByTestId('screen-reputation-below')
  await value.fill('1000000')
  await value.blur()
  await expect(value).toHaveValue('100000')
  await page.getByTestId('settings-archive').click()
  await expect(page.getByTestId('archive-total')).toContainText('3 сообщения')
  await fits(page)
  await page.getByTestId('archive-delete-all').click()
  await button(page, 'Удалить').click()
  await expect(button(page, 'Удалить навсегда')).toBeVisible()
  await expect(page.locator('body')).not.toHaveAttribute('data-deleted', 'yes')
  await button(page, 'Удалить навсегда').click()
  await expect(page.locator('body')).toHaveAttribute('data-deleted', 'yes')
})
test('Участники группы, предупреждение о шифровании и выбор упоминания', async ({ page }) => {
  const request = page.waitForRequest(
    (r) => new URL(r.url()).pathname === '/src/features/messenger/services/matrix-service.ts'
  )
  await seed(page, 390)
  await patchStore(page, 'messenger-profile-cache', { userProfiles: { [ME.address]: ME } })
  await page.evaluate(
    async ({ peer, path }) => {
      const { matrixService } = await import(path)
      const userId =
        '@' + Array.from(new TextEncoder().encode(peer), (b) => b.toString(16)).join('') + ':test'
      const member = { userId, powerLevel: 100, membership: 'join' }
      matrixService.getClient = () => ({
        getRoom: () => ({ currentState: { getMembers: () => [member] } }),
      })
      const ui = (
        document.querySelector('#app') as unknown as TestApp
      ).__vue_app__.config.globalProperties.$pinia._s.get('messenger-ui')!
      ui.dialogs.find((d) => d.group)!.group!.unencrypted = 'public'
    },
    { peer: ME.address, path: (await request).url() }
  )
  await row(page, 'Клуб путешествий').click()
  await tools(page, 'О группе')
  await expect(page.getByTestId('group-unencrypted-note')).toBeVisible()
  await expect(page.getByTestId('group-members')).toContainText(ME.name)
  await expect(page.getByTestId('group-members')).toContainText('админ')
  await fits(page)
  await page.keyboard.press('Escape')
  await input(page).fill('@')
  await expect(page.getByTestId('mention-picker')).toContainText(ME.name)
  await input(page).press('Enter')
  await expect(input(page)).toHaveValue('@' + ME.name + ' ')
})
test('Канал загружает публикации из профиля, открывает пост и возвращается к ленте', async ({
  page,
}) => {
  await seed(page, 390)
  await useMockNode(page, {
    profiles: [ME, ALICE],
    posts: [{ txid: 'b'.repeat(64), address: ME.address, message: 'Дневник экспедиции', ago: 20 }],
    comments: [],
  })
  await patchStore(page, 'messenger-channels', {
    doc: { v: 1, items: { [ME.address]: { on: true, t: NOW * 1000, seen: (NOW - 60) * 1000 } } },
  })
  await chip(page, 'channels').click()
  await rows(page).first().getByRole('button').first().click()
  await expect(page.getByTestId('channel-post')).toContainText('Дневник экспедиции')
  await expect(page.getByTestId('channel-new-divider')).toBeVisible()
  await page.getByTestId('channel-post').locator('.bodyText').click()
  await expect(page.getByRole('dialog').last()).toContainText('Дневник экспедиции')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('channel-write')).toBeVisible()
  await expect(input(page)).toHaveCount(0)
})
test('MeshCore без радио показывает байты UTF-8 и не отправляет через Matrix', async ({ page }) => {
  await seed(page, 390)
  const key = 'mesh:mc:aaaaaaaaaaaa:u:bbbbbbbbbbbb'
  await patchStore(page, 'mesh-chat', {
    dialogs: [
      {
        id: key,
        network: 'meshcore',
        kind: 'direct',
        selfKey: 'aaaaaaaaaaaa',
        name: 'Маяк',
        lastTs: 0,
        unread: 0,
        createdAt: now,
      },
    ],
    messages: { [key]: [] },
  })
  await row(page, 'Маяк').click()
  await expect(page.getByTestId('mesh-status')).toContainText('MeshCore')
  await input(page).fill('ЯЯЯ')
  await expect(page.getByTestId('mesh-bytes')).toContainText('6')
  await expect(win(page).locator('[type=submit]')).toBeDisabled()
  await page.getByTestId('mesh-status').getByRole('link').click()
  await expect(page).toHaveURL(/#\/mesh\?net=meshcore$/)
})
test('Пересылка файла с комментарием в другой чат и системная отправка текста', async ({
  page,
}) => {
  await seed(page)
  await page.evaluate((room) => {
    const stores = (document.querySelector('#app') as unknown as TestApp).__vue_app__.config
      .globalProperties.$pinia._s
    const store = stores.get('messenger')!
    const last = stores.get('messenger-chat')!.messages[room]!.at(-1)!
    Object.assign(last, { type: 'file', info: { name: 'notes.txt', mimetype: 'text/plain' } })
    store.attachmentBlob = async () => new Blob(['TEST'])
    store.sendFile = async (to: string, file: File) => {
      document.body.dataset.file = to + ' ' + file.name + ' ' + (await file.text())
    }
    store.sendMessage = async (to: string, value: string) => {
      document.body.dataset.text = to + ' ' + value.trim()
    }
    Object.defineProperty(navigator, 'share', {
      value: async (data: ShareData) => {
        document.body.dataset.shared = data.text
      },
    })
  }, id)
  await row(page).click()
  await event(page, 55).getByTestId('message-actions').click()
  await page.getByTestId('message-share').click()
  const picker = page.getByTestId('share-to-chat')
  await expect(picker).toContainText('notes.txt')
  await picker.getByText('Мастерская', { exact: true }).click()
  await picker.locator('textarea').fill('Материалы')
  await page.getByTestId('share-to-chat-send').click()
  await expect(page.locator('body')).toHaveAttribute('data-file', '!design:test notes.txt TEST')
  await expect(page.locator('body')).toHaveAttribute('data-text', '!design:test Материалы')
  await event(page, 54).getByTestId('message-actions').click()
  await page.getByTestId('message-share').click()
  await picker.getByRole('button', { name: /Поделиться/ }).click()
  await expect(page.locator('body')).toHaveAttribute('data-shared', 'Как тебе идея?')
})
test('ZIP за один день, без соседних дат, приглашений и чужих комнат', async ({ page }) => {
  await seed(page)
  await page.evaluate(() => {
    const store = (
      document.querySelector('#app') as unknown as TestApp
    ).__vue_app__.config.globalProperties.$pinia._s.get('messenger')!
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined })
    store.exportHistory = async (room: string) =>
      ['2026-02-03T23:59:59', '2026-02-04T23:59:59', '2026-02-05T00:00:00'].map((date, i) => ({
        chatId: room,
        id: '$' + i,
        senderId: 'me',
        type: 'text',
        text: 'строка-' + i,
        timestamp: new Date(date).getTime(),
      }))
  })
  await page.getByTestId('export-all').click()
  await expect(page.getByRole('dialog', { name: 'Экспорт всех бесед' })).toBeVisible()
  await page.keyboard.press('Escape')
  await row(page).click()
  await tools(page, 'Экспорт беседы')
  await chooseOption(page.getByRole('combobox').last(), 'text')
  const dates = page.locator('input[type=date]')
  await dates.first().fill('2026-02-04')
  await dates.last().fill('2026-02-04')
  const download = page.waitForEvent('download')
  await page.getByTestId('export-save').click()
  const zip = unzipSync(await readFile(await (await download).path()))
  expect(Object.keys(zip).filter((k) => k.endsWith('/messages.md'))).toEqual(['chat-1/messages.md'])
  const text = strFromU8(zip['chat-1/messages.md']!)
  expect(text).toContain(id)
  expect(text).toContain('строка-1')
  expect(text).not.toMatch(/строка-[02]/)
})

test('Смена ширины не поднимает мессенджер над открытыми настройками', async ({ page }) => {
  await seed(page, 1440)
  await page.getByTestId('chat-settings').click()
  const settings = page.getByRole('dialog', { name: 'Настройки чатов' })
  await expect(settings).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(win(page)).toHaveAttribute('role', 'dialog')
  await page.getByTestId('settings-screen').click({ timeout: 5000 })
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(win(page)).toHaveAttribute('role', 'region')
  await page.keyboard.press('Escape')
  await expect(settings).toBeHidden()
  await expect(win(page)).toBeVisible()
})

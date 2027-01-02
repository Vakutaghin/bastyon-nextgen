import { test, expect, type Page, type Locator } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { ALICE } from './support/mock-album'
import { patchStore } from './support/orbit-store'
import { Routing, installTauriMock, REPORT, REPORT_V2, SECRET } from './support/mock-ipfs'

const entry = '/src/designs/orbit/feed.html#/my-files'
const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
const row = (page: Page, name = REPORT.name) =>
  page.getByRole('main').getByRole('listitem').filter({ hasText: name }).last()
type Override = Parameters<typeof installTauriMock>[2]
async function web(page: Page) {
  await useMockNode(page, { profiles: [ALICE], posts: [], comments: [] })
  await page.goto(entry)
  await expect(page.getByRole('main')).toContainText('для компьютера', { timeout: 25000 })
}
async function desktop(page: Page, override?: Override) {
  await web(page)
  const routing = new Routing()
  await page.route(/^https:\/\/delegated-ipfs\.dev\/routing\/v1\/ipns\//, (r) => routing.handle(r))
  const calls: string[] = []
  await installTauriMock(page, [], (cmd, args) => {
    calls.push(cmd)
    return override?.(cmd, args)
  })
  await patchStore(page, 'auth', {
    address: ALICE.address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: ALICE,
    keyPair: { privateKey: Array(32).fill(7) },
  })
  return { calls, routing }
}
async function menu(page: Page, name = REPORT.name) {
  await button(row(page, name), 'Действия').click()
  return page.getByRole('menu')
}
test('Без Tauri можно открыть ссылку. Приватный адрес не попадает в историю', async ({ page }) => {
  await web(page)
  await expect(button(page, 'Поделиться файлом…')).toHaveCount(0)
  await button(page, 'Открыть IPFS-браузер').last().click()
  const dialog = page.getByRole('dialog')
  const input = dialog.getByRole('textbox')
  await input.fill('bad link')
  await input.press('Enter')
  await expect(dialog.getByRole('alert')).toBeVisible()
  await input.fill('ipfs://' + SECRET.cid + '#key=' + 'a'.repeat(43) + '&name=s.pdf&size=1')
  await input.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Скачать приватный файл?' })).toBeVisible()
  await button(page, 'Отмена').click()
  expect(await page.evaluate(() => localStorage.getItem('ipfs:recent'))).toBeNull()
  expect(page.url()).toMatch(/#\/my-files$/)
})
test('Постоянная ссылка, QR и новая версия только из публичных файлов', async ({ page }) => {
  const { routing } = await desktop(page)
  await (await menu(page)).getByText('Постоянная ссылка').click()
  const dialog = page.getByRole('dialog', { name: 'Постоянная ссылка' })
  await expect(dialog.getByRole('img')).toBeVisible()
  const address = await dialog.getByRole('textbox').inputValue()
  expect(address).toMatch(/^ipns:\/\/k51/)
  const name = address.slice(7)
  expect(await routing.value(name)).toMatchObject({
    sequence: 1n,
    value: '/ipfs/' + REPORT.cid + '/' + REPORT.name,
  })
  const versions = dialog.getByRole('combobox')
  await versions.press('ArrowDown')
  const choices = page.getByRole('listbox').getByRole('option')
  await expect(choices).toHaveCount(1)
  await expect(choices).toHaveAttribute('data-value', REPORT_V2.cid)
  await versions.press('Enter')
  await button(dialog, 'Перевести ссылку').click()
  await expect(dialog.locator('strong').first()).toContainText(REPORT_V2.name)
  await expect(dialog.getByRole('textbox')).toHaveValue(address)
  await expect
    .poll(() => routing.value(name))
    .toMatchObject({
      sequence: 2n,
      value: '/ipfs/' + REPORT_V2.cid + '/' + REPORT_V2.name,
    })
  await expect(versions).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('heading', { name: /Постоянные ссылки/ })).toBeVisible()
  await button(page, 'Обновить на новую версию').click()
  await expect(dialog).toContainText(REPORT_V2.name)
})
test('Поиск, приватная отправка в чат и снятие с раздачи только после подтверждения', async ({
  page,
}) => {
  const { calls } = await desktop(page)
  await page.getByRole('searchbox', { name: 'Поиск по названию' }).fill(SECRET.name)
  await expect(row(page)).toHaveCount(0)
  const options = await menu(page, SECRET.name)
  await expect(options.getByRole('menuitem')).toHaveText([
    'Проверить раздачу',
    'Перестать раздавать',
  ])
  await page.keyboard.press('Escape')
  await button(row(page, SECRET.name), 'Отправить в чат').click()
  await expect(page.getByRole('dialog', { name: 'Отправить в чат' })).toContainText(SECRET.name)
  expect(
    await page.evaluate(() => {
      const app = document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: {
            globalProperties: { $pinia: { _s: Map<string, { target: { secret: boolean } }> } }
          }
        }
      }
      return app.__vue_app__.config.globalProperties.$pinia._s.get('share-to-chat')?.target.secret
    })
  ).toBe(true)
  await page.keyboard.press('Escape')
  await (await menu(page, SECRET.name)).getByText('Перестать раздавать').click()
  await button(page, 'Отмена').click()
  expect(calls).not.toContain('ipfs_unshare')
  await (await menu(page, SECRET.name)).getByText('Перестать раздавать').click()
  await button(page.getByRole('dialog'), 'Перестать раздавать').click()
  await expect(row(page, SECRET.name)).toHaveCount(0)
  expect(calls.filter((cmd) => cmd === 'ipfs_unshare')).toHaveLength(1)
})
test('Узел запускается, файл публикуется публично и приватно', async ({ page }) => {
  const published: unknown[] = []
  const { calls } = await desktop(page, (cmd, args) => {
    if (cmd === 'ipfs_status') return { value: { status: 'off', installed: true, gateway_port: 0 } }
    if (cmd === 'ipfs_ensure')
      return { value: { status: 'running', installed: true, gateway_port: 8080 } }
    if (cmd === 'ipfs_pick_files') return { value: [{ name: REPORT.name, size: 3, token: 'test' }] }
    if (cmd === 'ipfs_publish') {
      published.push(args.private)
      return { value: args.private ? SECRET : REPORT }
    }
  })
  await button(page, 'Запустить').click()
  await expect(button(page, 'Остановить')).toBeVisible()
  expect(calls).toContain('ipfs_ensure')
  await button(page, 'Поделиться файлом…').click()
  await expect(page.getByRole('dialog')).toContainText('ipfs://' + REPORT.cid + '/')
  await page.keyboard.press('Escape')
  await button(page, 'Поделиться приватно…').click()
  await expect(page.getByRole('dialog')).toContainText('ipfs://' + SECRET.cid + '#key=')
  expect(published).toEqual([false, true])
  await patchStore(page, 'auth', { address: null, isAuthenticated: false, accountEpoch: 1 })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText(SECRET.name)
})
test('Сбой списка, повтор запроса, подключение сервиса и повтор после ошибки хранения', async ({
  page,
}) => {
  let failed = true,
    configured = false,
    saved = false
  await desktop(page, (cmd) => {
    if (cmd === 'ipfs_shares' && failed) {
      failed = false
      return { error: 'offline' }
    }
    if (cmd === 'ipfs_pin_service_status') return { value: configured }
    if (cmd === 'ipfs_pin_service_set') configured = true
    if (cmd === 'ipfs_pin_remote') saved = true
    if (cmd === 'ipfs_share_status') return { value: { [REPORT.cid]: saved ? 'pinned' : 'failed' } }
  })
  await button(page, 'Повторить').click()
  await expect(row(page)).toBeVisible()
  await button(page, 'Подключить сервис…').click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('input[type="url"]').fill('https://storage.example.test')
  await dialog.locator('input[type="password"]').fill('test-only')
  await button(dialog, 'Сохранить').click()
  await expect(row(page)).toContainText('сервис не сохранил файл')
  await (await menu(page)).getByText('Сохранить на сервисе').click()
  await expect(row(page)).toContainText('сохранён на сервисе')
  await button(page, 'Настройки сервиса…').click()
  await expect(dialog.locator('input[type="password"]')).toHaveValue('')
  await button(dialog, 'Удалить сервис').click()
  await expect(row(page)).not.toContainText('сохранён на сервисе')
})
test('Tor блокирует публикацию до выбора файла', async ({ page }) => {
  const { calls } = await desktop(page)
  await expect(row(page)).toBeVisible()
  await patchStore(page, 'tor', { available: true, enabled: true })
  await button(page, 'Поделиться файлом…').click()
  await expect(page.getByRole('dialog', { name: 'Включён Tor' })).toBeVisible()
  expect(calls).not.toContain('ipfs_pick_files')
})

test('При смене аккаунта ожидающая приватная ссылка не открывается через запасной узел', async ({
  page,
}) => {
  const { calls } = await desktop(page, (cmd) =>
    cmd === 'ipfs_status'
      ? { value: { status: 'off', installed: false, gateway_port: 0 } }
      : undefined
  )
  await expect(row(page)).toBeVisible()
  await button(page, 'Открыть IPFS-браузер').click()
  const field = page.getByRole('dialog').getByRole('textbox')
  await field.fill('ipfs://' + SECRET.cid + '#key=' + 'b'.repeat(43) + '&name=s.pdf&size=2')
  await field.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Открыть IPFS-контент' })).toBeVisible()
  await patchStore(page, 'auth', { address: null, isAuthenticated: false, accountEpoch: 1 })
  await expect(page).toHaveURL(/#\/$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(calls).not.toContain('ipfs_ensure')
  expect(calls).not.toContain('ipfs_save_encrypted')
})

import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { seed, row, id, event } from './support/orbit-room'

test.use({ locale: 'ru-RU' })

test('Сведения о приложении - один файл из предпросмотра, старые отчёты свёрнуты', async ({
  page,
}) => {
  const address = 'PSupportDemo'
  await page.addInitScript(
    (value) => localStorage.setItem('bastyon_support_address', value),
    address
  )
  await page.route(/\/lib\/support-report-data\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
        export const collectSupportReport = async () => ({ errors: ['тест'.repeat(24000)] })
        export const reportJson = data => JSON.stringify(data, null, 2)
      `,
    })
  )
  await page.route(/\/lib\/support-account\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
      export const supportAddress={value:'PSupportDemo'}
      export const SUPPORT_ACCOUNT_NAME='bastyon_nextgen_supp'
      export const resolveSupportAddress=async()=>supportAddress.value
      export const confirmedSupportAddress=resolveSupportAddress
    `,
    })
  )
  await seed(page)
  await page.evaluate(
    ({ id, address }) => {
      const app = document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
        }
      }
      const stores = app.__vue_app__.config.globalProperties.$pinia._s
      const store = stores.get('messenger')!
      store.getDirectPartnerAddress = (room: string) => (room === id ? address : null)
      const messages = (
        stores.get('messenger-chat')!.messages as Record<string, Record<string, unknown>[]>
      )[id]!
      messages.at(-1)!.text = [
        'Сведения',
        '```bastyon-report 1234abcd 1/2',
        'архивный текст',
        '```',
      ].join('\n')
      store.sendFile = async (room: string, file: File) => {
        messages.push({
          id: '$report',
          chatId: room,
          senderId: 'me',
          type: 'file',
          status: 'sent',
          text: '',
          timestamp: Date.now(),
          url: URL.createObjectURL(file),
          info: { name: file.name, mimetype: file.type, size: file.size },
        })
      }
    },
    { id, address }
  )
  await row(page).click()
  const old = event(page, 55).locator('details')
  await expect(old.locator('summary')).toContainText('часть 1 из 2')
  await expect(old.locator('pre')).toBeHidden()
  await old.locator('summary').click()
  await expect(old.locator('pre')).toHaveText('архивный текст')
  const action = page
    .getByTestId('chat-history')
    .getByRole('button', { name: 'Передать анонимную диагностическую информацию' })
  await expect(action).toHaveCount(1)
  await expect(action).toBeInViewport()
  await expect
    .poll(async () =>
      action.evaluate((el) => el.previousElementSibling?.getAttribute('data-event'))
    )
    .toBe('$55')
  await action.click()
  const dialog = page.getByRole('dialog', { name: 'Анонимная диагностика для поддержки' })
  await expect(dialog.locator('pre')).toBeVisible()
  const preview = await dialog.locator('pre').textContent()
  expect(preview!.length).toBeGreaterThan(80000)
  const send = dialog.getByRole('button', { name: 'Отправить', exact: true })
  await expect(send).toBeInViewport({ ratio: 1 })
  await send.click()
  await expect(dialog).toHaveCount(0)
  const attachment = page.locator('[data-event="$report"]')
  await expect(attachment).toHaveCount(1)
  await expect(action).toHaveCount(1)
  await expect
    .poll(async () =>
      action.evaluate((el) => el.previousElementSibling?.getAttribute('data-event'))
    )
    .toBe('$report')
  await expect(attachment).toContainText(/bastyon-report-.*\.json/)
  // В headless Chromium нет системного диалога сохранения.
  await page.evaluate(() => {
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined })
  })
  const pending = page.waitForEvent('download', { timeout: 10000 })
  await attachment.getByRole('button', { name: 'Скачать' }).click()
  const download = await pending
  expect(download.suggestedFilename()).toMatch(/^bastyon-report-.*\.json$/)
  expect(await readFile(await download.path(), 'utf8')).toBe(preview)
})

test('Сведения о приложении на телефоне - локальный отчет и отмена', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('bastyon_support_address', 'PSupportDemo'))
  await seed(page, 390)
  await page.evaluate((roomId) => {
    const app = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
      }
    }
    const store = app.__vue_app__.config.globalProperties.$pinia._s.get('messenger')!
    store.getDirectPartnerAddress = (room: string) => (room === roomId ? 'PSupportDemo' : null)
  }, id)
  await row(page).click()
  const action = page
    .getByTestId('chat-history')
    .getByRole('button', { name: 'Передать анонимную диагностическую информацию' })
  await expect(action).toBeInViewport({ ratio: 0.99 })
  expect(await action.evaluate((btn) => btn.scrollWidth <= btn.clientWidth)).toBe(true)
  await action.click()
  const modal = page.getByRole('dialog', { name: 'Анонимная диагностика для поддержки' })
  await expect(modal).toContainText('Поддержка увидит ваш профиль')
  await expect(modal.locator('pre')).toContainText('"schema": 2')
  const json = await modal.locator('pre').textContent()
  expect(json).not.toMatch(/PSupportDemo|Пилот|private-marker|userAgent|generatedAt|"checks"/)
  await modal.getByRole('button', { name: 'Отмена' }).click()
  await expect(modal).toHaveCount(0)
  await expect(action).toHaveCount(1)
})

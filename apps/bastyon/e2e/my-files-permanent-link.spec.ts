import { test, expect, type Page } from '@playwright/test'
import { Routing, installTauriMock, REPORT, REPORT_V2 } from './support/mock-ipfs'
import { useMockNode, type MockNodeData } from './support/mock-node'
import { UI } from '../src/components/testing/ui-selectors'

/**
 * «Мои файлы» → постоянная ссылка: создать ссылку на файл, увидеть её с
 * QR-кодом и перевести на новую версию. Приложение думает, что оно в Tauri:
 * `__TAURI_INTERNALS__` подменён после входа (как в mesh.spec.ts), команды
 * ipfs_* отвечает тест. delegated routing — словарь в тесте, который, как
 * DHT, проверяет подпись и не берёт запись со старым номером.
 */

const MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const DATA: MockNodeData = { profiles: [], posts: [], comments: [] }
async function signIn(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Войти' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Вход в аккаунт' })
  await dialog.locator('input, textarea').first().fill(MNEMONIC)
  await dialog.getByRole('button', { name: 'Войти' }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
}

async function goTo(page: Page, path: string): Promise<void> {
  await page.evaluate((to) => {
    const el = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: { globalProperties: { $router: { push: (p: string) => Promise<unknown> } } }
      }
    }
    return el.__vue_app__.config.globalProperties.$router.push(to)
  }, path)
}

test('постоянная ссылка: создать, QR, перевести на новую версию', async ({ page }) => {
  test.setTimeout(120_000)
  const routing = new Routing()
  const kuboPuts: string[] = []

  await useMockNode(page, DATA)
  await page.route(/^https:\/\/delegated-ipfs\.dev\/routing\/v1\/ipns\//, (route) =>
    routing.handle(route)
  )
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await signIn(page)
  await installTauriMock(page, kuboPuts)
  await goTo(page, '/my-files')

  const report = page
    .locator('div', { hasText: REPORT.name })
    .filter({ has: page.getByRole('button', { name: 'Перестать раздавать' }) })
    .last()
  await expect(report).toBeVisible({ timeout: 15_000 })
  // У приватного файла постоянной ссылки нет.
  await expect(page.getByRole('button', { name: 'Постоянная ссылка' })).toHaveCount(2)

  await report.getByRole('button', { name: 'Постоянная ссылка' }).click()
  const dialog = page.getByRole('dialog', { name: 'Постоянная ссылка' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('textbox', { name: 'Постоянная ссылка' })).toHaveValue(
    /^ipns:\/\/k51[0-9a-z]{50,}$/
  )
  const name0 = (
    await dialog.getByRole('textbox', { name: 'Постоянная ссылка' }).inputValue()
  ).slice('ipns://'.length)
  await expect(dialog).toContainText(`Сейчас ведёт на «${REPORT.name}»`)
  await expect(dialog.getByRole('img', { name: 'QR-код постоянной ссылки' })).toBeVisible()
  expect(await routing.value(name0)).toMatchObject({
    value: `/ipfs/${REPORT.cid}/${REPORT.name}`,
    sequence: 1n,
  })
  await expect.poll(() => kuboPuts).toEqual([name0])

  // Новая версия: выбрать файл и перевести ссылку.
  await dialog.locator(UI.select).click()
  await page.locator(UI.selectOption, { hasText: REPORT_V2.name }).click()
  await dialog.getByRole('button', { name: 'Перевести ссылку' }).click()
  await expect(dialog).toContainText(`Сейчас ведёт на «${REPORT_V2.name}»`)
  expect(await routing.value(name0)).toMatchObject({
    value: `/ipfs/${REPORT_V2.cid}/${REPORT_V2.name}`,
    sequence: 2n,
  })
  await dialog.getByRole('button', { name: 'Закрыть' }).click()

  // В списке постоянных ссылок — куда ведёт ссылка.
  const section = page.getByRole('heading', { name: 'Постоянные ссылки' })
  await expect(section).toBeVisible()
  await expect(page.getByText(`ipns://${name0.slice(0, 10)}…${name0.slice(-6)}`)).toBeVisible()
})

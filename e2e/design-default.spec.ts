import { expect, test, type Page } from '@playwright/test'
import { goTo, prepareDesign } from './support/designs'

test.use({ storageState: { cookies: [], origins: [] } })

const choice = (page: Page) => page.evaluate(() => localStorage.getItem('bastyon_design'))
const button = (page: Page, target: string) =>
  page.getByRole('button', { name: 'Перейти на дизайн ' + target })

test('Первый запуск открывает Orbit и сохраняет только подтвержденный выбор', async ({ page }) => {
  test.setTimeout(150000)
  const app = await prepareDesign(page, 'Orbit', { profiles: [], posts: [] }, 'ru', true)
  await app.visit('/top?via=first#results')
  await expect(button(page, 'Classic')).toBeVisible({ timeout: 30000 })
  expect(await choice(page)).toBeNull()
  await button(page, 'Classic').click()
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await page.reload()
  await expect(button(page, 'Classic')).toBeVisible({ timeout: 30000 })
  expect(await choice(page)).toBeNull()
  for (const target of ['Classic', 'Orbit']) {
    // В Classic шапка доступна до окончания начальной навигации.
    await page.waitForLoadState('networkidle')
    await button(page, target).click()
    await page.getByRole('button', { name: 'Переключить', exact: true }).click()
    const next = button(page, target === 'Classic' ? 'Orbit' : 'Classic')
    await expect(next).toBeVisible({ timeout: 30000 })
    await page.waitForLoadState('networkidle')
    await page.reload()
    await expect(next).toBeVisible({ timeout: 25000 })
    expect(await choice(page)).toBe(target.toLowerCase())
    await expect(page).toHaveURL(/\/top\?via=first#results$/)
  }
  await app.fits()
})

test('После смены аккаунта и дизайна у каждого профиля свой черновик', async ({ page }) => {
  test.setTimeout(120000)
  const first = { address: 'PBXC5v3VYuYMCT5nQKNd1VJp2oMqccKtPy', name: 'test_reader' }
  const app = await prepareDesign(page, 'Orbit', { profiles: [first], posts: [] }, 'ru', true)
  await app.visit('/limits')
  const form = page.getByRole('dialog', { name: 'Вход в аккаунт' })
  const editor = page.locator('[data-draft-guard] textarea').first()
  const address = () => page.evaluate(() => localStorage.getItem('BST_USER_ADDRESS'))
  async function login(phrase: string) {
    await form.locator('input[type=password]').fill(phrase)
    await form.getByRole('button', { name: 'Войти', exact: true }).click()
    await expect(form).toBeHidden({ timeout: 20000 })
  }
  async function write(text: string) {
    await goTo(page, '/compose')
    await expect(editor).toHaveValue('', { timeout: 20000 })
    await editor.fill(text)
    await expect
      .poll(() =>
        page.evaluate(() => localStorage['bastyon_post_draft:' + localStorage.BST_USER_ADDRESS])
      )
      .toBe(text)
  }
  await login('abandon '.repeat(11) + 'about')
  await expect(page).toHaveURL(/\/limits$/)
  await write('Первый текст')
  await goTo(page, '/top')
  await page.getByRole('button', { name: 'Меню аккаунта' }).click()
  await page.getByRole('button', { name: 'Сменить аккаунт' }).click()
  const accounts = page.getByRole('dialog', { name: 'Сменить аккаунт' })
  await accounts.getByRole('button', { name: '+ Добавить аккаунт' }).click()
  await login('zoo '.repeat(11) + 'wrong')
  await expect(page).toHaveURL(/\/$/, { timeout: 25000 })
  const second = await address()
  expect(second).toBeTruthy()
  expect(second).not.toBe(first.address)
  await page.keyboard.press('Escape')
  await expect(accounts).toBeHidden()
  await write('Второй текст')
  await button(page, 'Classic').click()
  await page.getByRole('button', { name: 'Переключить', exact: true }).click()
  await expect(button(page, 'Orbit')).toBeVisible({ timeout: 25000 })
  await expect(editor).toHaveValue('Второй текст', { timeout: 20000 })
  expect(await address()).toBe(second)
  await goTo(page, '/top')
  await page.locator('[data-header-avatar]').click()
  await page.getByRole('menuitem', { name: 'Сменить аккаунт' }).click()
  await accounts.getByText(first.name, { exact: true }).click()
  await expect(accounts).toBeHidden({ timeout: 20000 })
  await expect.poll(address).toBe(first.address)
  await goTo(page, '/compose')
  await expect(editor).toHaveValue('Первый текст', { timeout: 20000 })
  expect(await choice(page)).toBe('classic')
  await app.fits()
})

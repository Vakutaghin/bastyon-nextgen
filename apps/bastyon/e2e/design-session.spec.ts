import { test, expect, type Page } from '@playwright/test'
import { designs, prepareDesign, signInTestUser, type Design } from './support/designs'

// Публичный вектор BIP39. Сеть блокируется до первого перехода.
const account = { address: 'PBXC5v3VYuYMCT5nQKNd1VJp2oMqccKtPy', name: 'test_reader' }
const phrase = 'abandon '.repeat(11) + 'about'
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true })
const login = (page: Page) => dialog(page, 'Вход в аккаунт')
async function client(page: Page, design: Design, path: string) {
  test.setTimeout(90000)
  const app = await prepareDesign(page, design, { profiles: [account], posts: [] }, 'ru', true)
  await app.visit(path)
  await expect(
    page.getByRole('button', {
      name: 'Перейти на дизайн ' + (design === 'Orbit' ? 'Classic' : 'Orbit'),
    })
  ).toBeAttached({ timeout: 20000 })
  return app
}
const back = (page: Page) =>
  page.evaluate(async () => (await import('/src/composables/use-back-button.ts')).handleBack())

for (const design of designs) {
  test(
    design + ' - вход с защищенной страницы, регистрация, восстановление и смена аккаунта',
    async ({ page }) => {
      const app = await client(page, design, '/limits?from=auth')
      const form = login(page)
      await expect(form).toBeVisible()
      await form.getByText('Зарегистрироваться', { exact: true }).click()
      const register = dialog(page, 'Регистрация')
      await expect(register).toBeVisible()
      await register.getByLabel('Псевдоним').fill('test_new')
      await register.getByText('Войти', { exact: true }).click()
      await expect(form).toBeVisible()
      await form.locator('input[type=password]').fill(phrase)
      await form.getByRole('button', { name: 'Войти', exact: true }).click()
      await expect(form).toBeHidden({ timeout: 20000 })
      await expect(page).toHaveURL(/\/limits\?from=auth$/)
      await page.reload()
      await expect(page.getByText(account.name, { exact: true }).first()).toBeVisible({
        timeout: 30000,
      })
      await expect(page).toHaveURL(/\/limits\?from=auth$/)
      await expect(form).toHaveCount(0)
      if (design === 'Orbit') {
        await page.getByRole('button', { name: 'Меню аккаунта' }).click()
        await page.getByRole('button', { name: 'Сменить аккаунт' }).click()
      } else {
        await page.locator('[data-header-avatar]').click()
        await page.getByRole('menuitem', { name: 'Сменить аккаунт' }).click()
      }
      const accounts = dialog(page, 'Сменить аккаунт')
      await accounts.getByRole('button', { name: '+ Добавить аккаунт' }).click()
      await expect(form).toBeVisible()
      expect(await back(page)).toBe(true)
      await expect(form).toBeHidden()
      await expect(accounts).toBeVisible()
      await accounts.getByRole('button', { name: '+ Добавить аккаунт' }).click()
      await form.locator('input[type=password]').fill('zoo '.repeat(11) + 'wrong')
      await form.getByRole('button', { name: 'Войти', exact: true }).click()
      await expect(form).toBeHidden({ timeout: 20000 })
      const address = () =>
        page.evaluate(
          async () =>
            (await import('/src/blockchain/store/auth-store.ts')).useAuthStore().getUserAddress
        )
      await expect.poll(address).not.toBe(account.address)
      expect(await address()).toBeTruthy()
      await expect(page).toHaveURL(/\/$/, { timeout: 25000 })
      await accounts.getByText(account.name, { exact: true }).click()
      await expect.poll(address).toBe(account.address)
      await expect(accounts).toBeHidden()
      await app.fits()
    }
  )
  test(design + ' - отмена входа и капчи на телефоне', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    const app = await client(page, design, '/settings')
    if (design === 'Orbit') {
      await page.evaluate(() =>
        document.documentElement.style.setProperty('--android-inset-top', '28px')
      )
      await expect(page.locator('[data-screen-edge=top]').first()).toHaveCSS('padding-top', '28px')
    }
    await expect(login(page)).toBeVisible()
    await app.fits()
    expect(await back(page)).toBe(true)
    await expect(login(page)).toBeHidden()
    await expect(page).toHaveURL(/\/$/)
    await page.evaluate(async () => {
      const { showCaptchaModal } = await import('/src/services/dialogs.ts')
      void showCaptchaModal({
        captcha: {
          id: 'test',
          img: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"/>',
        },
        reason: 'registration',
      }).catch((e) => {
        document.body.dataset.result = e.message
      })
    })
    const captcha = dialog(page, 'Регистрация аккаунта')
    await expect(captcha.locator('img')).toHaveAttribute('src', /^data:image\/svg\+xml;base64,/)
    await captcha.locator('input').fill('test')
    expect(await back(page)).toBe(true)
    await expect(page.locator('body')).toHaveAttribute('data-result', 'Captcha cancelled')
    await expect(captcha).toBeHidden()
    await app.fits()
  })
  test(design + ' - в шапке только целые PKOIN', async ({ page }) => {
    await client(page, design, '/top')
    const profile = { ...account, reputation: 500, balance: 1_299_999_999 }
    await signInTestUser(page, profile)
    await expect(page.getByText('12 PKOIN', { exact: true }).first()).toBeVisible()
  })

  test(design + ' - повтор открытия кошелька, резервная копия и PIN', async ({ page }) => {
    const app = await client(page, design, '/top')
    await page.evaluate(async () => {
      const vault = await import('/src/blockchain/storage/vault/crypto-vault.ts')
      const { useAppLockStore } = await import('/src/stores/app-lock-store.ts')
      await vault.ensureInitialized()
      await useAppLockStore().enable('pin', '1572')
      const original = localStorage.getItem('BST_VAULT')!
      sessionStorage.setItem('test-copy', original)
      const damaged = JSON.parse(original)
      damaged.ct = 'corrupt'
      localStorage.setItem('BST_VAULT', JSON.stringify(damaged))
      localStorage.setItem('BST_VAULT_BACKUP', JSON.stringify(damaged))
    })
    await page.reload()
    const recovery = dialog(page, 'Не удалось открыть кошелек')
    await expect(recovery).toBeVisible({ timeout: 30000 })
    await expect(recovery).toContainText('V-DECRYPT')
    const retry = recovery.getByRole('button', { name: 'Повторить', exact: true })
    await retry.click()
    await expect(recovery.getByRole('alert')).toBeVisible()
    await page.evaluate(() =>
      localStorage.setItem('BST_VAULT_BACKUP', sessionStorage.getItem('test-copy')!)
    )
    await retry.click()
    await expect(recovery).toBeHidden()
    await expect(page.getByText('Забыли пин-код?')).toBeVisible()
    await page.keyboard.type('1572')
    await expect(page.getByText('Забыли пин-код?')).toBeHidden()
    expect(
      await page.evaluate(
        () => localStorage.getItem('BST_VAULT') === sessionStorage.getItem('test-copy')
      )
    ).toBe(true)
    await app.fits()
  })
  test(design + ' - сейф после перезагрузки и блокировка поверх страницы', async ({ page }) => {
    const app = await client(page, design, '/top')
    await page.evaluate(async () => {
      const vault = await import('/src/blockchain/storage/vault/crypto-vault.ts')
      await vault.ensureInitialized()
      await vault.enablePassphrase('local test only')
    })
    await page.reload()
    const vault = dialog(page, 'Разблокируйте кошелёк')
    await expect(vault).toBeVisible({ timeout: 30000 })
    await page.keyboard.press('Escape')
    await expect(vault).toBeVisible()
    const field = vault.locator('input[type=password]')
    await field.fill('wrong')
    await vault.getByRole('button', { name: 'Разблокировать' }).click()
    await expect(vault).toContainText('Неверная пароль-фраза.')
    await expect(field).toHaveValue('')
    await field.fill('local test only')
    await vault.getByRole('button', { name: 'Разблокировать' }).click()
    await expect(vault).toBeHidden()
    await page.evaluate(async () => {
      const { useAppLockStore } = await import('/src/stores/app-lock-store.ts')
      const store = useAppLockStore()
      await store.enable('pin', '1572')
      store.lock()
    })
    await expect(page.getByText('Забыли пин-код?')).toBeVisible()
    await back(page)
    await expect(page.getByText('Забыли пин-код?')).toBeVisible()
    await page.keyboard.type('1572')
    await expect(page.getByText('Забыли пин-код?')).toBeHidden()
    await app.fits()
  })
}

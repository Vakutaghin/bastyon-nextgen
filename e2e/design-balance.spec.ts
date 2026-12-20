import { test, expect } from '@playwright/test'
import { designs, goTo, prepareDesign, signInTestUser } from './support/designs'
import { ME } from './support/mock-album'
import { answer } from './support/orbit-payment'

for (const design of designs) {
  for (const [balance, whole, exact] of [
    [1_299_999_999, '12', '12.99999999'],
    [1, '0', '0.00000001'],
  ] as const) {
    test(design + ' - точность баланса ' + exact, async ({ page }) => {
      test.setTimeout(90000)
      await page.setViewportSize({ width: 1440, height: 900 })
      const profile = { ...ME, balance }
      const { visit, fits } = await prepareDesign(page, design, {
        profiles: [profile],
        posts: [],
        comments: [],
      })
      await page.route('**/getuserprofile', (route) => answer(route, [profile]))
      await page.route('**/txunspent', (route) => answer(route, []))
      await visit('/')
      await expect(page.getByRole('main').first()).toBeVisible({ timeout: 30000 })
      await signInTestUser(page, profile)
      const account = page.getByRole('button', {
        name: design === 'Classic' ? 'Аккаунт ' + ME.name : 'Меню аккаунта',
        exact: true,
      })
      await expect(
        account
          .getByText(whole + ' PKOIN', { exact: true })
          .filter({ visible: true })
          .first()
      ).toBeVisible()
      await goTo(page, '/wallets')
      const total =
        design === 'Orbit'
          ? page.getByTestId('wallet-summary').locator('.total')
          : page.getByText('Суммарный баланс всех кошельков', { exact: true }).locator('..')
      await expect(total).toContainText(exact + ' PKOIN')
      await page.setViewportSize({ width: 390, height: 840 })
      await expect(total).toBeVisible()
      await expect(total).toContainText(exact + ' PKOIN')
      if (design === 'Classic')
        await expect(account.getByText(whole, { exact: true })).toBeVisible()
      await fits()
    })
  }
}

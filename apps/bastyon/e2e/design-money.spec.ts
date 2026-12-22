import { expect, test } from '@playwright/test'
import { designs, goTo, prepareDesign } from './support/designs'
import { ALICE, ME } from './support/mock-album'
import { tip, hash, id, reply, useExplorer } from './support/mock-explorer'
import { setup, answer, sender, author, button } from './support/orbit-payment'

for (const design of designs) {
  test.describe(design + ' - кошелек и блокчейн', () => {
    test.setTimeout(120000)
    test('Перевод, отмена и подтверждение одной операции на подменной ноде', async ({ page }) => {
      const state = await setup(page, 390, {}, design)
      await goTo(page, '/wallets?tab=transfers')
      const recipient = page.getByRole('textbox', { name: 'Получатель (имя или адрес)' })
      const amount = page.getByRole('textbox', { name: 'Сумма (PKOIN)' })
      const review = page.getByRole(design === 'Classic' ? 'group' : 'dialog', {
        name: 'Подтверждение платежа',
      })
      await recipient.fill(author)
      await amount.fill('1,5')
      await button(page, 'Проверить перевод').click()
      await expect(review).toContainText('1.49999 PKOIN')
      await expect(review).toContainText(author)
      expect(state.sent).toHaveLength(0)
      await review.getByRole('button', { name: 'Отмена' }).click()
      await expect(amount).toHaveValue('1,5')
      expect(state.sent).toHaveLength(0)
      await button(page, 'Проверить перевод').click()
      await review.getByRole('button', { name: 'Подтвердить' }).click()
      await expect(recipient).toHaveValue('', { timeout: 15000 })
      expect(state.sent).toHaveLength(1)
      expect(state.sent[0]?.[1]).toMatchObject({
        reciever: { v: [{ address: author, amount: 1.49999 }] },
        feemode: { v: 'include' },
      })
      await state.fits()
    })
    test('Лимиты текущего аккаунта, покупка и ссылки монетизации', async ({ page }) => {
      await page.route('**/getuserstate', (r) =>
        answer(r, [
          { address: author, post_unspent: 99, post_spent: 2 },
          {
            address: sender,
            trial: true,
            reputation: 5,
            balance: 0,
            post_unspent: 0,
            post_spent: 3,
          },
        ])
      )
      await page.route('**/market_chart?*', (r) => r.fulfill({ json: { prices: [] } }))
      const state = await setup(page, 1280, {}, design)
      await goTo(page, '/limits')
      await expect(page.getByRole('main')).toContainText(/0\s*\/\s*3/)
      await expect(button(page, 'Увеличить лимиты')).toBeVisible()
      await button(page, 'Увеличить лимиты').click()
      await expect(page).toHaveURL(/\/wallets\?tab=buy$/)
      await expect(page.getByRole('main')).toContainText(sender)
      await goTo(page, '/monetization')
      await expect(button(page, 'support@bastyon.com')).toBeVisible()
      await expect(page.getByRole('link', { name: /Где купить и продать/ })).toHaveAttribute(
        'href',
        /\/wallets\?tab=buy$/
      )
      await page.getByRole('link', { name: /История операций/ }).click()
      await expect(page).toHaveURL(/\/wallets\?tab=history$/)
      await page.goBack()
      await expect(page).toHaveURL(/\/monetization$/)
      expect(state.sent).toHaveLength(0)
      await state.fits()
    })
    test('Платные подписки, срок, переход на вкладку автора и возврат', async ({ page }) => {
      await page.route('**/getfromtotransactions', (r) => {
        if (r.request().method() === 'OPTIONS') return answer(r, null)
        const [from] = r.request().postDataJSON().parameters
        return answer(r, [
          {
            addrFrom: from ? sender : author,
            addrTo: from ? author : sender,
            amount: 2e8,
            time: Math.floor(Date.now() / 1000) - 86400,
            hash: 'e'.repeat(64),
          },
        ])
      })
      const state = await setup(
        page,
        1280,
        { settings: { [author]: { paidsubscription: 2 }, [sender]: { paidsubscription: 2 } } },
        design
      )
      await goTo(page, '/paid-subscriptions')
      const main = page.getByRole('main')
      await expect(main).toContainText('Срок: 1 месяц')
      await expect(button(page, 'Продлить')).toBeVisible()
      await main.getByText('Мои подписчики', { exact: true }).click()
      await expect(page).toHaveURL(/tab=subscribers/)
      await expect(main).toContainText('Пейзаж')
      await expect(main).toContainText('2 PKOIN')
      await page.goBack()
      await expect(page).toHaveURL(/\/$/)
      expect(state.sent).toHaveLength(0)
      await state.fits()
    })
    test('Обзор, блок, транзакция, графики, сеть, кошельки и адрес', async ({ page }) => {
      const { visit, fits } = await prepareDesign(page, design, {
        profiles: [ALICE, ME],
        posts: [],
        comments: [],
        network: {
          pool: ['5.9.10.10'],
          clients: 120,
          peers: { '5.9.10.10': [{ addr: '8.8.8.8:37070' }], '8.8.8.8': [] },
        },
      })
      await useExplorer(page)
      await page.route('**/getaddressinfo', (r) => reply(r, { balance: 12.5, lastChange: tip }))
      const main = page.getByRole('main')
      const link = (path: string) => main.locator('a[href$="/explorer/' + path + '"]').first()
      await visit('/explorer')
      await link('block/' + hash(tip)).click()
      await expect(page).toHaveURL(new RegExp('/block/' + hash(tip) + '$'))
      await expect(main.getByRole('heading', { name: 'Транзакции в блоке' })).toBeVisible()
      await expect(main).toContainText('52')
      await link('tx/' + id).click()
      await expect(page).toHaveURL(new RegExp('/tx/' + id + '$'))
      await expect(main).toContainText('0.05 PKOIN')
      await expect(main).toContainText('Оценка поста')
      await page.goBack()
      await expect(page).toHaveURL(new RegExp('/block/' + hash(tip) + '$'))
      await expect(main.getByRole('heading', { name: 'Транзакции в блоке' })).toBeVisible()
      await goTo(page, '/explorer/stats')
      await button(page, '48 ч').click()
      await expect(button(page, '48 ч')).toHaveAttribute('aria-pressed', 'true')
      await link('network').click()
      await expect(main).toContainText('Карта сети ещё не собрана')
      await button(page, 'Собрать карту сети').first().click()
      await expect(main).toContainText('Карта собрана', { timeout: 30000 })
      await link('wallets').click()
      await expect(main).toContainText('Активные адреса')
      await link('address/' + ALICE.address).click()
      await expect(main).toContainText(ALICE.address)
      await expect(main).toContainText(/12[,.]5 PKOIN/)
      await fits()
    })
  })
}

import { expect, test, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { setup, author, sender, post, button, review, answer } from './support/orbit-payment'
import { patchStore } from './support/orbit-store'
import { goTo as visit } from './support/designs'
test.use({ locale: 'ru-RU' })
const now = Math.floor(Date.now() / 1000)
const subscription = (from: string, to: string, amount: number, age = 1) => ({
  addrFrom: from,
  addrTo: to,
  amount: amount * 1e8,
  time: now - age * 86400,
  hash: String(age).padStart(64, 'a'),
})
async function start(page: Page, width = 390) {
  const data = {
    mine: [] as ReturnType<typeof subscription>[] | null,
    received: [subscription(author, sender, 2), subscription('PReader', sender, 2, 60)],
  }
  await page.route('**/getfromtotransactions', (route) => {
    if (route.request().method() === 'OPTIONS') return answer(route, null)
    const [from] = route.request().postDataJSON().parameters
    return answer(route, from ? data.mine : data.received)
  })
  const state = await setup(page, width, {
    subscribes: [author],
    settings: {
      [author]: { paidsubscription: 2 },
      [sender]: { paidsubscription: 2, pin: post, cover: 'cover', monetization: false },
    },
    posts: [{ address: author, txid: post, message: 'Скрытый текст', settings: { f: '3' } }],
  })
  return { state, data }
}
async function fits(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  ).toBeLessThanOrEqual(1)
}
test('Гость видит условия, контакты и справку без личной статистики', async ({ page }) => {
  await useMockNode(page, { profiles: [], posts: [], comments: [] })
  await page.goto('/src/designs/orbit/feed.html#/monetization')
  const info = page.getByTestId('monetization')
  await expect(info).toContainText('support@bastyon.com', { timeout: 30000 })
  await expect(info.locator('a[href="#/help/how-to-buy-pkoin"]')).toBeVisible()
  await expect(page.getByTestId('wallet-history')).toHaveCount(0)
})
test('Заработок ведет к выплатам. Учитывается только свой выход, без дублей и чаевых', async ({
  page,
}) => {
  await start(page, 320)
  const payment = {
    txid: '7'.repeat(64),
    height: 120,
    type: 1,
    nTime: now,
    vin: [{ address: author, value: 9 }],
    vout: [
      { value: 0, scriptPubKey: { hex: '6a0e613a6d6f6e6574697a6174696f6e' } },
      { value: 6, scriptPubKey: { addresses: ['PAnother'] } },
      { value: 2.125, scriptPubKey: { addresses: [sender] } },
    ],
  }
  await page.route('**/getaddresstransactions', (r) =>
    answer(r, [payment, payment, { ...payment, txid: '8'.repeat(64), vout: payment.vout.slice(1) }])
  )
  await visit(page, '/wallets?tab=earnings')
  await page.getByTestId('earnings-monetization').click()
  const latest = page.getByTestId('latest-payout')
  await expect(latest).toContainText(/2[,.]125 PKOIN/)
  await expect(latest).toContainText('Последняя выплата')
  await expect(latest).toContainText(/\d{2}\.\d{2}\.\d{4}/)
  await latest.click()
  await expect(page.getByRole('dialog')).toContainText(payment.txid)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('payout-total')).toContainText(/2[,.]125 PKOIN/)
  await expect(page.getByTestId('wallet-history').getByRole('link')).toHaveCount(1)
  await fits(page)
  await page.getByTestId('wallet-history').getByRole('link').click()
  await expect(page.getByRole('dialog')).toContainText(payment.txid)
  await page.keyboard.press('Escape')
  await button(page, 'Скопировать адрес').click()
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('copied')))
    .toBe('support@bastyon.com')
})
test('Закрытый пост, смена тарифа, отмена, проверка списания и доступ после оплаты', async ({
  page,
}) => {
  const { state } = await start(page, 320)
  const card = page.locator('.post-card').first()
  await expect(card).not.toContainText('Скрытый текст')
  const offer = card.getByTestId('paid-post').getByRole('button', { name: /Оформить/ })
  await expect(offer).toBeVisible({ timeout: 15000 })
  await state.fits()
  await offer.click()
  const offers = page.getByTestId('subscription-offers')
  await expect(offers.getByRole('radio')).toHaveCount(3)
  await offers.getByRole('checkbox').check()
  await offers.getByRole('radio').nth(1).check()
  await expect(offers.getByRole('checkbox')).not.toBeChecked()
  await offers.getByRole('checkbox').check()
  await button(page, 'Оплатить 11 PKOIN').click()
  await expect(review(page)).toContainText('11.00001 PKOIN')
  await expect(review(page)).toContainText(author)
  await review(page).getByRole('button', { name: 'Отмена' }).click()
  expect(state.sent).toHaveLength(0)
  await button(page, 'Оплатить 11 PKOIN').click()
  await button(page, 'Подтвердить').click()
  await expect(card).toContainText('Скрытый текст', { timeout: 15000 })
  expect(state.sent).toHaveLength(1)
  expect(state.sent[0]?.[1]).toMatchObject({
    message: { v: 'a:subscription' },
    reciever: { v: [{ address: author, amount: 11 }] },
  })
  await visit(page, '/paid-subscriptions')
  await expect(page.getByTestId('my-subscriptions')).toContainText('11 PKOIN')
  await button(page, 'Продлить').click()
  await expect(offers).toContainText('9 PKOIN')
  await fits(page)
})
test('Профиль, повтор после ошибки платежей и смена аккаунта до отправки', async ({ page }) => {
  const { data, state } = await start(page, 1024)
  await visit(page, '/' + author)
  await expect(page.getByTestId('paid-profile')).toContainText('2 PKOIN')
  data.mine = null
  await page.getByTestId('paid-profile').click()
  const offers = page.getByTestId('subscription-offers')
  await expect(offers).toContainText('Не удалось проверить подписку')
  data.mine = [subscription(sender, author, 2)]
  await offers.getByRole('button', { name: 'Повторить' }).click()
  await expect(offers).toContainText('доплата')
  await offers.getByRole('checkbox').check()
  await button(page, 'Оплатить 9 PKOIN').click()
  await expect(review(page)).toBeVisible()
  await patchStore(page, 'auth', { address: author })
  await expect(page.getByTestId('payment-review')).toHaveCount(0)
  await expect(offers).toHaveCount(0)
  expect(state.sent).toHaveLength(0)
})
test('Статистика автора, истекшие подписки, цена, отмена отключения и сохранение accSet', async ({
  page,
}) => {
  const { state } = await start(page, 320)
  await visit(page, '/paid-subscriptions')
  await page.getByTestId('subscription-tabs').getByText('Мои подписчики').click()
  const stats = page.getByTestId('subscribers')
  await expect(stats).toContainText('4 PKOIN')
  await expect(stats).toContainText('Не подписан на вас')
  await stats.getByRole('button').click()
  await expect(stats).toContainText('закончилась')
  const form = page.getByTestId('price-editor')
  await form.getByRole('button', { name: 'Отключить' }).click()
  await page.getByRole('dialog').getByText('Отмена').click()
  expect(state.sent).toHaveLength(0)
  await form.getByRole('textbox').fill('1501')
  await expect(form.getByRole('alert')).toBeVisible()
  await form.getByRole('textbox').fill('5')
  await expect(form).toContainText(/27[,.]5 PKOIN/)
  await fits(page)
  await form.getByRole('button', { name: 'Сохранить цену' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Сохранить цену' }).click()
  await expect(form).toContainText('ждёт подтверждения сети', { timeout: 15000 })
  await expect(form.getByRole('textbox')).toBeDisabled()
  expect(state.sent).toHaveLength(1)
  expect(state.sent[0]?.slice(1)).toEqual([
    { d: JSON.stringify({ pin: post, monetization: false, paidsubscription: 5, cover: 'cover' }) },
    'accSet',
  ])
})

test('Меню аккаунта, истекший срок, нехватка средств и отказ от повторной оплаты', async ({
  page,
}) => {
  const { data, state } = await start(page, 1440)
  data.mine = [subscription(sender, author, 2, 60)]
  state.amount = 1
  await button(page, 'Меню аккаунта').click()
  await button(page, 'Платные подписки').click()
  await expect(page.getByTestId('subscription-tabs')).toBeVisible()
  await button(page, 'Оформить снова').click()
  const offers = page.getByTestId('subscription-offers')
  await expect(offers).toContainText('не хватает PKOIN')
  await offers.getByRole('checkbox').check()
  await expect(button(page, 'Оплатить 2 PKOIN')).toBeDisabled()
  await page.keyboard.press('Escape')
  expect(state.sent).toEqual([])
})

test('Отключение подписки требует подтверждения и отправляет цену -1', async ({ page }) => {
  const { state } = await start(page)
  await visit(page, '/paid-subscriptions?tab=subscribers')
  const form = page.getByTestId('price-editor')
  await form.getByRole('button', { name: 'Отключить' }).click()
  expect(state.sent).toHaveLength(0)
  await page.getByRole('dialog').getByRole('button', { name: 'Отключить' }).click()
  await expect(form).toContainText('Платная подписка отключена')
  expect(state.sent).toHaveLength(1)
  expect(state.sent[0]?.slice(1)).toEqual([
    { d: JSON.stringify({ pin: post, monetization: false, paidsubscription: -1, cover: 'cover' }) },
    'accSet',
  ])
})

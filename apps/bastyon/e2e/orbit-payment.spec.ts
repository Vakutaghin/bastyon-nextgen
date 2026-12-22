import { expect, test, type Page } from '@playwright/test'
import { patchStore } from './support/orbit-store'
import { setup, author, post, external, button, review } from './support/orbit-payment'

test.use({ locale: 'ru-RU' })

async function openTransfer(page: Page) {
  await page.evaluate(() => {
    location.hash = '/wallets?tab=transfers'
  })
  const form = page.getByTestId('wallet-transfer')
  await expect(form).toBeVisible({ timeout: 15000 })
  return {
    form,
    recipient: form.getByLabel('Получатель (имя или адрес)'),
    amount: form.getByLabel('Сумма (PKOIN)'),
    check: button(page, 'Проверить перевод'),
  }
}
async function postAction(page: Page, name: string) {
  await page
    .locator('.post-card')
    .first()
    .locator('header')
    .getByRole('button', { name: 'Действия' })
    .click()
  await page.getByRole('menuitem', { name, exact: true }).click()
}
test('Адрес и поиск, лимит сообщения, оба режима комиссии и одна отправка', async ({ page }) => {
  const state = await setup(page, 320)
  const { form, recipient, amount, check } = await openTransfer(page)
  await expect(form).toContainText('Доступно: 20 PKOIN')
  await button(page, 'Получение').click()
  await expect(form.getByRole('img')).toBeVisible()
  await button(page, 'Отправка').click()
  await recipient.fill(author.slice(0, -1) + 'B')
  await expect(form.getByRole('alert')).toBeVisible()
  await recipient.fill('Пей')
  await expect(form.locator('.results')).toBeInViewport({ ratio: 1 })
  await form.getByRole('button', { name: /Пейзаж/ }).click()
  await expect(recipient).toHaveValue(author)
  await amount.fill('0.00001699')
  await expect(check).toBeDisabled()
  await amount.fill('1.000000001')
  await expect(check).toBeDisabled()
  await amount.fill('1,5')
  const message = form.locator('textarea')
  await message.fill('я'.repeat(45))
  await expect(message).toHaveValue('я'.repeat(40))
  await check.click()
  await expect(review(page)).toContainText('1.49999 PKOIN')
  await expect(review(page)).toContainText(author)
  await page.keyboard.press('Escape')
  await expect(review(page)).toHaveCount(0)
  expect(state.sent).toHaveLength(0)
  await button(page, 'Отправитель платит').click()
  await check.click()
  await expect(review(page)).toContainText('1.50001 PKOIN')
  await button(page, 'Подтвердить').evaluate((el: HTMLButtonElement) => {
    el.click()
    el.click()
  })
  await expect(form).toContainText('Перевод отправлен', { timeout: 15000 })
  await expect(recipient).toHaveValue('')
  expect(state.sent).toHaveLength(1)
  expect(state.sent[0]?.[1]).toMatchObject({
    reciever: { v: [{ address: author, amount: 1.5 }] },
    feemode: { v: 'exclude' },
    message: { v: 'я'.repeat(40) },
  })
})
test('Недостаток средств, сдача меньше порога, повторная проверка монет и смена аккаунта', async ({
  page,
}) => {
  const state = await setup(page)
  const { form, recipient, amount, check } = await openTransfer(page)
  await recipient.fill(author)
  await amount.fill('30')
  await check.click()
  await expect(form.getByRole('alert')).toContainText('Недостаточно')
  await amount.fill('19.999999')
  await check.click()
  await expect(review(page)).toContainText('0.000011 PKOIN')
  await expect(review(page)).toContainText('20 PKOIN')
  state.id = 'e'.repeat(64)
  await button(page, 'Подтвердить').click()
  await expect(form.getByRole('alert')).toContainText('монеты изменились')
  await check.click()
  await expect(review(page)).toBeVisible()
  await patchStore(page, 'auth', { address: author })
  await expect(review(page)).toHaveCount(0)
  await expect(amount).toHaveValue('')
  expect(state.sent).toHaveLength(0)
})
test('Неопределенный результат сохраняет TXID и требует проверки истории даже после ухода со страницы', async ({
  page,
}) => {
  const state = await setup(page)
  state.fail = true
  const { form, recipient, amount, check } = await openTransfer(page)
  await recipient.fill(author)
  await amount.fill('1')
  await check.click()
  await button(page, 'Подтвердить').click()
  await expect(form.getByRole('alert')).toContainText('Транзакция могла уйти', { timeout: 15000 })
  const id = await form.locator('code').innerText()
  expect(id).toMatch(/^[a-f0-9]{64}$/)
  await page.getByTestId('wallet-tabs').getByText('Балансы').click()
  await expect(form).toHaveCount(0)
  state.id = 'e'.repeat(64)
  await openTransfer(page)
  await recipient.fill(author)
  await amount.fill('1')
  await check.click()
  await expect(review(page)).toContainText(id)
  await expect(button(page, 'Подтвердить')).toBeDisabled()
  await review(page).getByRole('checkbox').check()
  await expect(button(page, 'Подтвердить')).toBeEnabled()
  await button(page, 'Отмена').click()
  expect(state.sent).toHaveLength(1)
})
test('Чаевые из меню поста, копирование другого адреса, отмена и перевод с меткой', async ({
  page,
}) => {
  const state = await setup(page, 320)
  await postAction(page, 'Чаевые')
  const dialog = page.getByRole('dialog', { name: 'Чаевые автору' })
  await dialog.getByRole('button', { name: /Ethereum/ }).click()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('copied'))).toBe(external)
  expect(state.sent).toHaveLength(0)
  await button(page, '1').click()
  await button(page, 'Отправить 1 PKOIN').click()
  await expect(review(page)).toContainText('0.99999 PKOIN')
  await review(page).getByRole('button', { name: 'Отмена' }).click()
  await expect(dialog.getByRole('textbox')).toHaveValue('1')
  await button(page, 'Отправить 1 PKOIN').click()
  await button(page, 'Подтвердить').click()
  await expect(dialog).toHaveCount(0, { timeout: 15000 })
  expect(state.sent).toHaveLength(1)
  expect(state.sent[0]?.[1]).toMatchObject({
    message: { v: 'a:donate' },
    reciever: { v: [{ address: author, amount: 0.99999 }] },
  })
})
test('Продвижение, повтор запроса баланса, прогноз, проверка поста и contentBoost', async ({
  page,
}) => {
  const state = await setup(page, 1440)
  state.amount = null
  await postAction(page, 'Продвинуть')
  const dialog = page.getByRole('dialog', { name: 'Продвинуть пост' })
  await expect(dialog.getByRole('alert')).toContainText('Не удалось загрузить')
  state.amount = 20
  await dialog.getByRole('button', { name: 'Повторить' }).click()
  await expect(dialog).toContainText('Доступно: 20 PKOIN')
  await dialog.getByRole('button', { name: /Для 100/ }).click()
  await button(page, 'Продвинуть 10 PKOIN').click()
  await expect(review(page)).toContainText(post)
  await expect(review(page)).toContainText('10.00000001 PKOIN')
  await button(page, 'Подтвердить').click()
  await expect(dialog).toHaveCount(0, { timeout: 15000 })
  expect(state.sent).toHaveLength(1)
  expect(state.sent[0]?.slice(1)).toEqual([{ content: post }, 'contentBoost'])
})

import { test, expect } from '@playwright/test'
import { ALICE, ME, CORS } from './support/mock-album'
import { row, message, seed, event } from './support/orbit-room'
import { patchStore } from './support/orbit-store'

test.use({ locale: 'ru-RU' })

for (const width of [1440, 390]) {
  test(
    'Групповой чат. Карточка перевода и приватная загрузка, ширина ' + width,
    async ({ page }) => {
      const chatId = '!travel:test'
      const first = 'a'.repeat(64)
      const second = 'b'.repeat(64)
      const url = 'bastyon://i?stx=' + first + '&node=node.invalid:38081'
      const calls: string[] = []
      await seed(page, width)
      await page.route(/\.pocketnet\.app:8899\/rpc(-ex)?\/gettransactions/, async (route) => {
        const [[txid]] = route.request().postDataJSON().parameters
        calls.push(txid)
        const data = [
          {
            txid,
            type: 1,
            height: 101,
            vin: [{ address: ME.address, value: 3 }],
            vout: [
              { value: 1.74, scriptPubKey: { addresses: [ME.address] } },
              { value: 1.25, scriptPubKey: { addresses: [ALICE.address] } },
            ],
          },
        ]
        await route.fulfill({ headers: CORS, json: { result: 'success', data } })
      })
      await patchStore(page, 'messenger-chat', {
        messages: {
          [chatId]: [
            { ...message(1), chatId, text: url },
            {
              ...message(2),
              chatId,
              encrypted: true,
              text: 'Чек ' + url.replace(first, second) + '.',
            },
          ],
        },
        history: { [chatId]: { reachedStart: true } },
      })
      await row(page, 'Клуб путешествий').click()
      const receipt = event(page, 1)
      await expect(receipt).toContainText('1.25 PKOIN')
      await expect(receipt).not.toContainText('node.invalid')
      await expect(receipt.locator('[title="' + ME.address + '"]')).toContainText('от ')
      await expect(receipt.locator('[title="' + ALICE.address + '"]')).toContainText('на ')
      const link = receipt.getByRole('link', { name: 'В обозревателе' })
      await expect(link).toHaveAttribute('href', url)
      const hidden = event(page, 2)
      await expect(hidden).toContainText('Чек Транзакция bbbbbbbb…bbbbbb.')
      await expect(hidden).not.toContainText('1.25 PKOIN')
      expect(calls).toEqual([first])
      await hidden.getByRole('button', { name: 'Загрузить данные транзакции' }).click()
      await expect(hidden).toContainText('1.25 PKOIN')
      expect(calls).toEqual([first, second])
      expect(await receipt.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      await link.click()
      await expect(page).toHaveURL(new RegExp('/explorer/tx/' + first + '$'))
    }
  )
}

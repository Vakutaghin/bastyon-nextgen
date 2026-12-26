import { expect, test } from '@playwright/test'
import { designs, prepareDesign } from './support/designs'

for (const design of designs) {
  test(design + ' повторяет пустой ответ профиля на той же странице', async ({ page }) => {
    const author = { address: 'POrbitStudio111111111111111111111', name: 'TestAuthor' }
    const client = await prepareDesign(page, design, { profiles: [author], posts: [] }, 'ru', true)
    let empty = true
    await page.route('**/getuserprofile', (route) =>
      empty && route.request().postData()?.includes(author.address)
        ? route.fulfill({
            headers: { 'Access-Control-Allow-Origin': '*' },
            json: { result: 'success', data: [] },
          })
        : route.fallback()
    )
    await client.visit('/' + author.address + '?tab=posts')
    const url = page.url()
    const alert = page.getByRole('alert').filter({ hasText: 'Не удалось загрузить профиль' })
    await expect(alert).toBeVisible({ timeout: 15000 })
    empty = false
    await alert.getByRole('button', { name: 'Попробовать ещё' }).click()
    await expect(alert).toHaveCount(0)
    await expect(page.getByText(author.name, { exact: true }).first()).toBeVisible()
    await expect(page).toHaveURL(url)
  })
}

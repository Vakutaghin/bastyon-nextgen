import { expect, test } from '@playwright/test'
import { designs, goTo, prepareDesign, signInTestUser } from './support/designs'
import { ME } from './support/mock-album'

const app = { id: 'demo.app', name: 'Demo Lab', scope: 'demo.example' }

for (const design of designs) {
  test(design + ' - разрешение из каталога, отзыв и отказ после перезапуска', async ({ page }) => {
    test.setTimeout(120000)
    page.setDefaultTimeout(15000)
    const { visit, fits } = await prepareDesign(page, design, {
      profiles: [ME],
      posts: [],
      comments: [],
      apps: [app],
    })
    await page.route('https://demo.example/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        headers: { 'Cross-Origin-Embedder-Policy': 'credentialless' },
        body: `<main>Waiting</main><script>
        addEventListener('message', ({data}) => {
          if (data.response === 'check') document.querySelector('main').textContent =
            data.error?.code || data.data?.address || 'unknown'
        })
        parent.postMessage({event:'loaded'}, '*')
      </script>`,
      })
    )
    const result = page.frameLocator('iframe').locator('main')
    const dialog = page.getByRole('dialog').filter({ hasText: 'Доступ к адресу' })
    const requestAccount = async () => {
      await visit('/miniapps')
      await signInTestUser(page)
      await page
        .getByRole('main')
        .getByRole('button', { name: /Demo Lab/ })
        .first()
        .click()
      await expect(result).toHaveText('Waiting')
      await result.evaluate(() => parent.postMessage({ id: 'check', action: 'account' }, '*'))
    }

    await requestAccount()
    await dialog.getByRole('button', { name: 'Разрешить' }).click()
    await expect(result).toHaveText(ME.address)
    await requestAccount()
    await expect(result).toHaveText(ME.address)
    await expect(dialog).toHaveCount(0)

    await goTo(page, '/settings?tab=appPermissions')
    const grants = page.getByRole('group', { name: /Demo Lab|demo\.app/ })
    await grants.getByRole('button', { name: 'Отозвать', exact: true }).click()
    await expect(grants).toHaveCount(0)

    await requestAccount()
    await dialog.getByRole('button', { name: 'Отказать' }).click()
    await expect(result).toHaveText('permission_denied')
    await requestAccount()
    await expect(result).toHaveText('permission_denied')
    await expect(dialog).toHaveCount(0)
    await fits()
  })
}

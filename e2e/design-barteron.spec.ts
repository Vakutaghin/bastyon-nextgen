import { expect, test } from '@playwright/test'
import { designs, goTo, prepareDesign, signInTestUser } from './support/designs'
import { ME } from './support/mock-album'

const old = { id: 'barteron.pocketnet.app', name: 'Barteron', scope: 'barteron.club' }
const demo = { id: 'demo.app', name: 'Demo Lab', scope: 'demo.example' }

for (const design of designs) {
  test(
    design + ' - обновление Barteron сохраняет одну кнопку и выбор разрешений',
    async ({ page }) => {
      test.setTimeout(120000)
      await page.setViewportSize({ width: 1440, height: 900 })
      const { visit, fits } = await prepareDesign(page, design, {
        profiles: [ME],
        posts: [],
        comments: [],
        apps: [old, demo],
      })
      // Состояние до переименования. В избранном старое имя, доступ к чату отозван.
      await page.addInitScript((app) => {
        if (window !== window.top || sessionStorage.getItem('legacy-fixture')) return
        sessionStorage.setItem('legacy-fixture', '1')
        const save = (key: string, value: unknown) =>
          localStorage.setItem('mini-apps:' + key, JSON.stringify(value))
        save('favorites', [{ ...app, icon: '', addedAt: 1 }])
        save('perms-index', [app.id])
        save('perms-seeded', { [app.id]: ['account', 'chat'] })
        save('perms:' + app.id, [
          {
            permission: 'account',
            state: 'granted',
            source: 'user',
            grantedAt: 1,
            origin: 'https://' + app.scope,
          },
        ])
      }, old)
      await page.route('https://barteron.club/**', (route) =>
        route.fulfill({
          contentType: 'text/html',
          headers: { 'Cross-Origin-Embedder-Policy': 'credentialless' },
          body: '<main>Test shop</main><script>parent.postMessage({event:"loaded"},"*")</script>',
        })
      )
      await visit('/')
      const main = page.getByRole('main')
      const pin = page.locator('button[title^="Barteron"]')
      for (const reload of [false, true]) {
        if (reload) await page.reload()
        await expect(pin).toHaveCount(1, { timeout: 30000 })
        await expect(pin).toHaveAttribute('title', 'Barteron NextGen')
      }
      await goTo(page, '/miniapps')
      await expect(main.getByRole('button', { name: /Demo Lab/ })).toBeVisible({ timeout: 30000 })
      await expect(main.getByText(/^Barteron/)).toHaveCount(0)
      await signInTestUser(page)
      await goTo(page, '/settings?tab=appPermissions')
      const grants = main.getByRole('group', { name: 'Barteron NextGen' })
      await expect(grants.getByRole('button', { name: 'Отозвать', exact: true })).toHaveCount(1)
      await expect(grants).toContainText('Аккаунт')
      await goTo(page, '/')
      await pin.click()
      await expect(page).toHaveURL(/\/app\/barteron\.pocketnet\.app$/)
      await expect(page.frameLocator('iframe').getByText('Test shop')).toBeVisible()
      await fits()
    }
  )
}

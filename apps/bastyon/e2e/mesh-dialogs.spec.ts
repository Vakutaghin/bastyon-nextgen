import { test, expect, type Page } from '@playwright/test'
import { prepareDesign, designs } from './support/designs'
import { ME } from './support/mock-album'
import { patchStore } from './support/orbit-store'

async function open(page: Page) {
  await patchStore(page, 'auth', {
    address: ME.address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: ME,
  })
  await page.evaluate(async () => {
    const s = (
      document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: {
            globalProperties: {
              $pinia: { _s: Map<string, Record<string, (...args: unknown[]) => Promise<void>>> }
            }
          }
        }
      }
    ).__vue_app__.config.globalProperties.$pinia._s
    const ui = s.get('messenger-ui')!
    const chat = s.get('mesh-chat')!
    await chat.receiveLxmf!(
      {
        kind: 'message',
        id: 'aa'.repeat(32),
        from: 'bc'.repeat(16),
        title: '',
        content: 'Local packet',
        timestamp: 123456,
        signed: true,
        method: 'direct',
      },
      'af'.repeat(16),
      'Radio peer'
    )
    ui.setDialogs!([
      {
        id: '!room:test.invalid',
        partner: { id: '@peer:test.invalid', name: 'Matrix peer' },
        unreadCount: 0,
        createdAt: 1,
      },
      {
        id: '!invite:test.invalid',
        partner: { id: '@inviter:test.invalid', name: 'Invitation peer' },
        unreadCount: 1,
        invite: true,
        createdAt: 2,
      },
    ])
    ui.$patch!({ isFullScreen: true, isOpen: false })
  })
}
for (const design of designs) {
  test(
    design + ' - offline chat filters, local deletion and compact keyboard',
    async ({ page }) => {
      test.setTimeout(90000)
      await page.route('**/_matrix/**', (r) => r.abort())
      const app = await prepareDesign(page, design, { profiles: [ME], posts: [], comments: [] })
      await app.visit('/')
      if (design === 'Classic')
        await page.getByRole('button', { name: 'Войти' }).first().click({ trial: true })
      await open(page)
      const list = page.getByTestId('chat-list-scroll')
      await expect(list).toContainText('Matrix peer')
      await expect(list).toContainText('Radio peer')
      await page.locator('[data-network="bastyon"]').click()
      await expect(list).not.toContainText('Radio peer')
      await page.locator('[data-filter="invites"]').click()
      await expect(list).toContainText('Invitation peer')
      await expect(list).not.toContainText('Matrix peer')
      await page.locator('[data-filter="invites"]').click()
      await page.locator('[data-network="mesh"]').click()
      await page.locator('[data-filter="unread"]').click()
      await expect(list).not.toContainText('Invitation peer')
      await expect(list).toContainText('Radio peer')
      await page.locator('[data-filter="unread"]').click()
      if (design === 'Classic') await page.getByTestId('chat-search-open').click()
      const search = page.getByTestId('chat-search-input')
      await search.fill('peer')
      await expect(page.getByTestId('chat-search-results')).toContainText('Radio peer')
      await expect(page.getByTestId('chat-search-results')).not.toContainText('Matrix peer')
      await search.fill('')
      await expect(list).not.toContainText('Matrix peer')
      await expect(list).toContainText('Radio peer')
      await page.reload()
      await page.locator('#app > *').first().waitFor({ state: 'attached' })
      if (design === 'Classic')
        await page.getByRole('button', { name: 'Войти' }).first().click({ trial: true })
      await open(page)
      await expect(page.locator('[data-network="mesh"]')).toHaveAttribute('aria-pressed', 'true')
      await page.setViewportSize({ width: 393, height: 851 })
      await list.getByText('Radio peer', { exact: true }).first().click()
      await page.getByRole('button', { name: 'Заблокировать', exact: true }).click()
      await page.getByRole('button', { name: 'Разблокировать', exact: true }).click()
      const message = page.getByText('Local packet', { exact: true }).last()
      await message.click({ button: 'right' })
      await page.getByText('Удалить у меня', { exact: true }).click()
      await page.getByRole('button', { name: 'Удалить у меня', exact: true }).last().click()
      await expect(message).toBeHidden()
      const input = page.getByPlaceholder('Сообщение по радио')
      await input.fill('строка 1\nстрока 2\nстрока 3')
      for (const [width, height] of [
        [393, 548],
        [802, 145],
        [393, 851],
        [393, 548],
      ]) {
        await page.setViewportSize({ width: width!, height: height! })
        await input.focus()
        // Дать visualViewport обработать поворот до имитации события нативной клавиатуры.
        await page.evaluate(async () => {
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
          document.documentElement.dataset.keyboard = 'open'
        })
        for (const el of [
          input,
          page.getByRole('button', { name: 'Отправить сообщение', exact: true }).last(),
        ]) {
          await expect
            .poll(() =>
              el.evaluate((node) => {
                const r = node.getBoundingClientRect()
                return r.bottom <= innerHeight + 1 &&
                  r.top >= 0 &&
                  r.left >= 0 &&
                  r.right <= innerWidth + 1
                  ? true
                  : [node.tagName, r.x, r.y, r.width, r.height, innerWidth, innerHeight]
              })
            )
            .toBe(true)
        }
        await expect(input).toHaveValue('строка 1\nстрока 2\nстрока 3')
      }
      await app.fits()
    }
  )
}

import { test, expect } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { ALICE, BOOK, part, useChapters, book } from './support/mock-album'
import { skipFileWithoutWebKitMedia } from './support/webkit-media'

skipFileWithoutWebKitMedia()
for (const orbit of [false, true]) {
  const design = orbit ? 'Orbit' : 'Classic'
  const path = orbit ? '/src/designs/orbit/feed.html#/' : '/'
  test(design + ' - главы, скорость и личные закладки на телефоне', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 720 })
    await useMockNode(page, {
      profiles: [ALICE],
      comments: [],
      posts: [
        {
          txid: BOOK,
          address: ALICE.address,
          type: 'audio',
          url: part(1),
          message: '0:00 Начало\n17:42:30 Встреча\n29:59:00 Финал',
        },
      ],
    })
    await useChapters(page)
    await page.goto(path)
    if (!orbit) await page.getByRole('button', { name: 'Понятно' }).click({ timeout: 18000 })
    const button = page.getByTestId('listening-open').first()
    await expect(button).toBeVisible({ timeout: 20000 })
    await button.click()
    const panel = page.getByRole('dialog', { name: 'Главы и закладки' })
    await expect(panel.getByText('17:42:30')).toBeVisible()
    await expect(panel).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(panel.locator('[aria-current=true]')).toContainText('Начало')
    await panel.getByRole('button', { name: 'Добавить закладку' }).click()
    await panel.getByPlaceholder('Название').fill('На завтра')
    await panel.getByRole('button', { name: 'Сохранить' }).click()
    await panel.getByRole('button', { name: '3x', exact: true }).click()
    await panel.getByRole('button', { name: 'До конца главы' }).click()
    await expect(panel.getByRole('button', { name: 'До конца главы' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await expect(panel.getByText('На завтра')).toBeVisible()
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await page.reload()
    await button.click()
    await expect(panel.getByRole('button', { name: '3x', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await expect(panel.getByText('На завтра')).toBeVisible()
    await panel.getByRole('button', { name: 'Удалить 0:00' }).click()
    await expect(panel.getByText('На завтра')).toHaveCount(0)
    await panel.getByRole('textbox').fill('0:61')
    await panel.getByRole('button', { name: 'Перейти' }).click()
    await expect(panel.getByRole('alert')).toBeVisible()
    await panel.getByRole('textbox').fill('0:01')
    await panel.getByRole('button', { name: 'Перейти' }).click()
    await expect(panel).toBeHidden()
    await expect
      .poll(() =>
        page
          .locator('video')
          .first()
          .evaluate((v: HTMLVideoElement) => v.currentTime)
      )
      .toBeGreaterThanOrEqual(1)
  })
  test(design + ' - таймер останавливает книгу перед следующим файлом', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 760 })
    await useMockNode(page, book(3))
    const server = await useChapters(page)
    await page.goto(path)
    if (!orbit) await page.getByRole('button', { name: 'Понятно' }).click({ timeout: 18000 })
    await page.getByTestId('post-audio-row').first().click({ timeout: 18000 })
    const mini = page.getByTestId('mini-player')
    await mini.getByTestId('listening-open').click()
    const panel = page.getByRole('dialog', { name: 'Главы и закладки' })
    await expect(panel.locator('[aria-current=true]')).toContainText('Глава 1')
    await panel.getByRole('button', { name: 'До конца главы' }).click()
    await panel.getByRole('button', { name: 'Закрыть' }).click()
    await expect(page.getByTestId('mini-player-toggle')).toHaveAttribute('aria-label', 'Играть', {
      timeout: 6000,
    })
    await expect(mini).toContainText('Глава 1')
    expect(server.played).toEqual(['chapter-1'])
    expect(await mini.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  })
}

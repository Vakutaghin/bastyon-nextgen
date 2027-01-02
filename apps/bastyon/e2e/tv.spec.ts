import { test, expect } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { useMockPeerTube, PEERTUBE_HOST, VIDEO_ID } from './support/mock-peertube'

test('TV: пульт, избранное, поиск, просмотр и возврат к карточке', async ({ page }) => {
  test.setTimeout(65000)
  const profile = { address: 'PAmockAlice1111111111111111111111', name: 'tv_test' }
  await useMockNode(page, {
    profiles: [profile],
    comments: [],
    posts: Array.from({ length: 10 }, (_, n) => ({
      txid: String(n).padStart(64, 'a'),
      address: profile.address,
      message: 'Фильм номер ' + n,
      type: 'video',
      url: 'peertube://' + PEERTUBE_HOST + '/' + VIDEO_ID,
    })),
  })
  await useMockPeerTube(page)
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  const keys = async (...names: string[]) => {
    for (const name of names) await page.keyboard.press(name)
  }
  await page.goto('/tv.html')
  const play = page.locator('.hero .primary')
  await expect(play).toBeFocused({ timeout: 25000 })
  await keys('ArrowDown', 'ArrowRight', 'ArrowDown')
  await expect(page.locator('.card').nth(5)).toBeFocused()
  await keys('ArrowUp', 'ArrowUp', 'ArrowLeft')
  await expect(play).toBeFocused()
  await keys('ArrowRight', 'Enter')
  await expect(page.locator('.hero [aria-pressed]')).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(play).toBeFocused({ timeout: 12000 })
  await keys('ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter')
  const cards = page.locator('.card')
  await expect(cards).toHaveCount(1)
  await keys('ArrowLeft', 'Enter')
  await expect(page.getByRole('searchbox')).toBeFocused()
  await page.keyboard.insertText('номер 3')
  await keys('Enter')
  await expect(cards.first()).toBeFocused()
  await expect(cards.first()).toContainText('номер 3')
  await keys('Enter')
  const time = () => page.locator('video').evaluate((v) => (v as HTMLVideoElement).currentTime)
  await expect.poll(time, { timeout: 12000 }).toBeGreaterThan(0.3)
  await keys('Enter')
  await expect
    .poll(() => page.locator('video').evaluate((v) => (v as HTMLVideoElement).paused))
    .toBe(true)
  await keys('ArrowRight')
  await expect.poll(time).toBeGreaterThan(9)
  await keys('Escape')
  await expect(cards.first()).toBeFocused()
  await keys('Escape', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter')
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toContainText('номер 3')
  await keys('ArrowDown')
  await expect(cards.first()).toBeFocused()
  await keys('ArrowDown', 'Enter')
  await expect(cards).toHaveCount(0)
  expect(errors).toEqual([])
})

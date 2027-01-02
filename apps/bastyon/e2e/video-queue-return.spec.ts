import { test, expect, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { useMockPeerTube, VIDEO_URL } from './support/mock-peertube'
import { skipFileWithoutWebKitMedia } from './support/webkit-media'
import type { usePlaybackQueueStore } from '@/stores/playback-queue-store'

skipFileWithoutWebKitMedia()

const alice = { address: 'PAmockAlice1111111111111111111111', name: 'tester_alice' }
const txid = 'a'.repeat(64)

async function returnFromBackground(page: Page, orbit: boolean, play: boolean) {
  await useMockNode(page, {
    profiles: [alice],
    comments: [],
    posts: [
      { txid, address: alice.address, message: 'Позиция в очереди', type: 'video', url: VIDEO_URL },
    ],
  })
  await useMockPeerTube(page, { hls: play })
  await page.goto(orbit ? '/src/designs/orbit/feed.html#/' : '/')
  await page.waitForSelector('#app > *', { timeout: 30000 })
  if (!orbit)
    await page
      .getByRole('button', { name: 'Понятно' })
      .click({ timeout: 4000 })
      .catch(() => {})
  await page.locator('video').first().waitFor({ state: 'attached' })
  // Подменяем только результат перехода ExoPlayer. Далее работают настоящие
  // очередь, страница поста и плеер с 30-секундной записью.
  await page.evaluate(
    async ({ txid, url, play }) => {
      const app = document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: {
            globalProperties: {
              $router: { push: (path: string) => Promise<void> }
              $pinia: { _s: Map<string, unknown> }
            }
          }
        }
      }
      const { $router, $pinia } = app.__vue_app__.config.globalProperties
      const queue = $pinia._s.get('playback-queue') as ReturnType<typeof usePlaybackQueueStore>
      const prefs = $pinia._s.get('appPreferences') as { videoAutoplay: boolean }
      prefs.videoAutoplay = true
      const item = {
        id: txid,
        url,
        type: 'video' as const,
        title: 'Ролик',
        artist: '',
        address: 'PA',
        cover: null,
        duration: 30,
      }
      queue.play([{ ...item, id: 'first' }, item])
      queue.goTo(1, { position: 7.5, play })
      document.addEventListener(
        'playing',
        (event) => {
          if (event.target instanceof HTMLVideoElement && !event.target.dataset.startTime) {
            event.target.dataset.startTime = String(event.target.currentTime)
          }
        },
        true
      )
      await $router.push('/post/' + txid + '?queue=1')
    },
    { txid, url: VIDEO_URL, play }
  )
  await expect(page).toHaveURL(new RegExp(txid + '\\?queue=1$'))
  await expect(page.getByTestId('up-next')).toBeVisible()
}

for (const orbit of [false, true]) {
  const design = orbit ? 'Orbit' : 'Classic'
  for (const play of [false, true]) {
    test(
      design +
        ' сохраняет позицию после перехода в фоне, ' +
        (play ? 'продолжить' : 'оставить на паузе'),
      async ({ page }) => {
        await returnFromBackground(page, orbit, play)
        const video = page.locator('video').first()
        if (!play) {
          const button = page.getByRole('button', { name: 'Смотреть', exact: true }).first()
          await expect(button).toBeVisible()
          await expect(video).toHaveJSProperty('paused', true)
          await button.click()
        }
        await expect(video).toHaveAttribute('data-start-time', /.+/, { timeout: 15000 })
        const first = Number(await video.getAttribute('data-start-time'))
        expect(first).toBeGreaterThanOrEqual(7.4)
        expect(first).toBeLessThan(8.5)
        await expect
          .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
          .toBeGreaterThan(first)
        await expect(video).toHaveJSProperty('paused', false)
      }
    )
  }
}

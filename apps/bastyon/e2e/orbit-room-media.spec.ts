import { expect, test } from '@playwright/test'
import { seed, row, id } from './support/orbit-room'

test.use({ locale: 'ru-RU' })
test('Orbit video is sent only after confirming a local preview', async ({ page }) => {
  await seed(page, 390)
  await row(page).click()
  await page.evaluate(() => {
    const store = (
      document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
        }
      }
    ).__vue_app__.config.globalProperties.$pinia._s.get('messenger')!
    store.sendVideo = async (room: string, file: File) =>
      sessionStorage.setItem('video', room + ' ' + file.name)
  })
  await page.getByRole('button', { name: 'Прикрепить', exact: true }).click()
  await page.getByText('Фото и видео', { exact: true }).click()
  const picker = page.locator('input[accept*="video/"]').first()
  const clip = {
    name: 'clip.webm',
    mimeType: 'video/webm',
    buffer: Buffer.from(
      await page.evaluate(async () => {
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')!
        const stream = canvas.captureStream(20)
        const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' })
        const blob = new Promise<Blob>((resolve) => {
          recorder.ondataavailable = (e) => resolve(e.data)
        })
        recorder.start()
        for (let i = 0; i < 5; i++) {
          ctx.fillRect(i * 20, 20, 20, 20)
          await new Promise((r) => setTimeout(r, 70))
        }
        recorder.stop()
        stream.getTracks().forEach((track) => track.stop())
        return Array.from(new Uint8Array(await (await blob).arrayBuffer()))
      })
    ),
  }
  const dialog = page.locator('dialog[open]')
  await picker.setInputFiles(clip)
  await expect(dialog.locator('video')).toHaveAttribute('src', /^blob:/)
  await expect
    .poll(() => dialog.locator('video').evaluate((v) => (v as HTMLVideoElement).videoWidth))
    .toBe(300)
  await dialog.getByRole('button', { name: /Отмен/ }).click()
  await expect(dialog).toHaveCount(0)
  expect(await page.evaluate(() => sessionStorage.getItem('video'))).toBeNull()
  await page.getByRole('button', { name: 'Прикрепить', exact: true }).click()
  await page.getByText('Фото и видео', { exact: true }).click()
  await picker.setInputFiles(clip)
  await dialog.getByRole('button', { name: /Отправить/ }).click()
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('video')))
    .toBe(id + ' clip.webm')
})

test('Orbit loads a visible image and discards corrupt cached data on retry', async ({ page }) => {
  await seed(page, 390)
  await page.evaluate((room) => {
    const stores = (
      document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
        }
      }
    ).__vue_app__.config.globalProperties.$pinia._s
    const messages = stores.get('messenger-chat')!.messages as Record<string, unknown[]>
    messages[room] = [
      {
        id: '$image',
        chatId: room,
        senderId: '@pilot:test',
        type: 'image',
        timestamp: Date.now(),
        url: 'https://test/image',
        text: '',
        info: { name: 'example.png' },
        status: 'sent',
      },
    ]
    const canvas = document.createElement('canvas')
    stores.get('messenger')!.fetchAndDecryptMedia = async (
      _: unknown,
      _mime: string,
      refresh: boolean
    ) => (refresh ? canvas.toDataURL() : URL.createObjectURL(new Blob(['broken'])))
  }, id)
  await row(page).click()
  const item = page.locator('[data-event="$image"]')
  await item.getByRole('button', { name: /повторить/i }).click({ timeout: 10000 })
  await expect
    .poll(() =>
      item
        .locator('img[alt="example.png"]')
        .evaluate((img) => (img as HTMLImageElement).naturalWidth)
    )
    .toBe(300)
})

import { expect, test } from '@playwright/test'

test('standalone chat previews video and sends a resized photo and a video in the selected room', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('PMockUser1111111111111111111111111_autorenew_snooze', String(Date.now()))
  )
  await page.goto('/')
  await expect(page.getByTestId('category-tiles')).toBeVisible()
  const jpeg = await page.evaluate(() => {
    const stores = (
      document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
        }
      }
    ).__vue_app__.config.globalProperties.$pinia._s
    const session = stores.get('barteron:session')!
    const sent: File[] = []
    session.sdk = {
      ...(session.sdk as object),
      inbox: {
        async history() {
          return {
            state: 'joined',
            name: 'Test',
            messages: sent.map((file, i) => ({
              id: String(i),
              mine: true,
              at: 100,
              media: file.type.split('/')[0],
            })),
          }
        },
        async sendMedia(id: string, file: File) {
          sent.push(file)
          sessionStorage.setItem(file.type, id + ' ' + file.name)
        },
        async readMedia(_room: string, id: string) {
          return sent[Number(id)]
        },
      },
    }
    stores.get('barteron:ui')!.inbox = '!test:host'
    const canvas = document.createElement('canvas')
    canvas.width = 2560
    return canvas.toDataURL('image/png').split(',')[1]!
  })
  const box = page.getByTestId('direct-inbox')
  const picker = box.locator('input[type=file]')
  await picker.setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from(jpeg, 'base64'),
  })
  await box.locator('form button[type=submit]').click()
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('image/jpeg')))
    .toBe('!test:host photo.jpg')
  await expect
    .poll(() => box.locator('.media img').evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBe(2048)
  await picker.setInputFiles({
    name: 'clip.webm',
    mimeType: 'video/webm',
    buffer: Buffer.from([26, 69, 223, 163]),
  })
  await expect(box.locator('form video')).toBeVisible()
  await box.locator('form button[type=submit]').click()
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('video/webm')))
    .toBe('!test:host clip.webm')
  await expect(box.locator('.media button')).toBeVisible()
})

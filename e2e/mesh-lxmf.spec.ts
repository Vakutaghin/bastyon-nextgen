import { test, expect } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { DATA, signIn, goTo, installTauriMock, RnsBridge } from './support/mock-mesh'
import { voiceAttachment } from '../src/mesh/voice'
import { readFileSync } from 'node:fs'
import { skipWithoutWebKitMedia } from './support/webkit-media'
test.describe('reticulum', () => {
  // Свой узел есть в десктопе на macOS и Linux; профиль «Desktop Chrome» —
  // это Windows, где узла нет.
  test.use({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  })

  test('start the node, meet a contact over LXMF, write and get an answer', async ({ page }) => {
    test.setTimeout(120_000)
    await useMockNode(page, DATA)
    await page.goto('/')
    await page.waitForSelector('#app > *', { timeout: 30_000 })
    await page
      .getByRole('button', { name: 'Понятно' })
      .click({ timeout: 5_000 })
      .catch(() => {})
    await signIn(page)
    const rns = new RnsBridge(page)
    await installTauriMock(page, rns)
    await goTo(page, '/mesh?net=reticulum')

    // Свой узел: адрес для собеседников.
    await expect(page.getByRole('tab', { name: 'Reticulum' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await page.getByRole('button', { name: 'Запустить' }).click()
    await expect(page.getByText(RnsBridge.ADDRESS)).toBeVisible()
    await expect(page.getByText('на связи 1 из 1')).toBeVisible()

    // Боб объявился в сети — он в собеседниках.
    const BOB = 'c3'.repeat(16)
    rns.emit({
      kind: 'announce',
      aspect: 'lxmf.delivery',
      dest: BOB,
      identity: 'd4'.repeat(16),
      name: 'Боб',
      hops: 1,
    })
    const bobRow = page.getByRole('listitem').filter({ hasText: 'Боб' })
    await expect(bobRow).toContainText('1 хоп')

    // Чат: сквозное шифрование, отправка и подтверждение.
    await bobRow.getByRole('button', { name: 'Написать' }).click()
    await expect(page.getByText('сквозное шифрование Reticulum: ключи в приложении')).toBeVisible()
    const input = page.getByPlaceholder('Сообщение по радио')
    await input.fill('Привет по Reticulum')
    await input.press('Enter')
    await expect
      .poll(() => rns.sent.map((m) => [m.to, m.content]))
      .toEqual([[BOB, 'Привет по Reticulum']])
    rns.emit({ kind: 'state', id: rns.sent[0]!.id, state: 'delivered' })
    await expect(page.getByTitle('Устройство собеседника подтвердило получение')).toBeVisible()

    // Ответ Боба приходит в тот же чат.
    rns.emit({
      kind: 'message',
      id: 'from-bob-1',
      from: BOB,
      title: '',
      content: 'Слышу тебя через Reticulum',
      timestamp: 1_790_000_000,
      signed: true,
      method: 'direct',
    })
    await expect(page.getByText('Слышу тебя через Reticulum')).toBeVisible()

    // Адрес lxmf@… в сообщении — кнопка «Написать через Reticulum» открывает чат.
    const CAROL = 'e7'.repeat(16)
    rns.emit({
      kind: 'message',
      id: 'from-bob-2',
      from: BOB,
      title: '',
      content: `Это Кэрол, пиши ей: lxmf@${CAROL}`,
      timestamp: 1_790_000_100,
      signed: true,
      method: 'direct',
    })
    await page.getByRole('button', { name: 'Написать через Reticulum' }).click()
    await expect(page.getByText('Слышу тебя через Reticulum')).toBeHidden()
    await page.getByPlaceholder('Сообщение по радио').fill('Привет, Кэрол')
    await page.getByPlaceholder('Сообщение по радио').press('Enter')
    await expect.poll(() => rns.sent.map((m) => m.to)).toContain(CAROL)
  })

  test('pictures and files over LXMF', async ({ page }) => {
    test.setTimeout(120_000)
    await useMockNode(page, DATA)
    await page.goto('/')
    await page.waitForSelector('#app > *', { timeout: 30_000 })
    await page
      .getByRole('button', { name: 'Понятно' })
      .click({ timeout: 5_000 })
      .catch(() => {})
    await signIn(page)
    const rns = new RnsBridge(page)
    await installTauriMock(page, rns)
    await goTo(page, '/mesh?net=reticulum')
    await page.getByRole('button', { name: 'Запустить' }).click()
    await expect(page.getByText(RnsBridge.ADDRESS)).toBeVisible()

    const BOB = 'c3'.repeat(16)
    rns.emit({
      kind: 'announce',
      aspect: 'lxmf.delivery',
      dest: BOB,
      identity: 'd4'.repeat(16),
      name: 'Боб',
      hops: 1,
    })
    const bobRow = page.getByRole('listitem').filter({ hasText: 'Боб' })
    await bobRow.getByRole('button', { name: 'Написать' }).click()

    // Картинка и файл от Боба (как шлёт Sideband): картинка видна в чате.
    const PIXEL =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    rns.emit({
      kind: 'message',
      id: 'from-bob-img',
      from: BOB,
      title: '',
      content: 'Вид из окна',
      timestamp: 1_790_000_000,
      signed: true,
      method: 'direct',
      attachments: [
        { kind: 'image', name: 'image.png', mime: 'image/png', data: PIXEL },
        { kind: 'file', name: 'route.gpx', mime: 'application/octet-stream', data: 'PGdweC8+' },
      ],
    })
    await expect(page.getByText('Вид из окна')).toBeVisible()
    await expect(page.locator('img[alt="image.png"]')).toHaveAttribute('src', /^blob:/)
    await expect(page.getByText('route.gpx')).toBeVisible()

    // Свой файл: через «Прикрепить», текст из поля — подписью.
    await page.getByPlaceholder('Сообщение по радио').fill('Держи план')
    await page
      .locator('input[type="file"]:not([accept])')
      .setInputFiles({ name: 'plan.txt', mimeType: 'text/plain', buffer: Buffer.from('plan') })
    await expect
      .poll(() =>
        rns.sent.map((m) => [m.content, m.attachments?.map((a) => [a.kind, a.name, a.data])])
      )
      .toEqual([['Держи план', [['file', 'plan.txt', 'cGxhbg==']]]])
    await expect(page.getByText('plan.txt')).toBeVisible()

    // Бумажное сообщение: текст из поля — в QR-код и ссылку lxm://.
    await page.getByPlaceholder('Сообщение по радио').fill('На бумаге')
    await page.getByRole('button', { name: 'Бумажное сообщение (QR-код)' }).click()
    const paper = page.getByRole('dialog', { name: 'Бумажное сообщение' })
    await expect(paper.locator('img')).toHaveAttribute('src', /^data:image\/png/)
    await expect(paper).toContainText(`lxm://${Buffer.from('На бумаге').toString('base64url')}`)
    await paper.getByRole('button', { name: 'Готово' }).click()
    await expect(paper).toBeHidden()
  })

  test('voice messages over LXMF', async ({ page }) => {
    skipWithoutWebKitMedia()
    test.setTimeout(120_000)
    // Микрофон — тон из WebAudio: MediaRecorder пишет его, как голос.
    await page.addInitScript(() => {
      // Через прототип: в WebKit navigator.mediaDevices на старте документа ещё нет.
      MediaDevices.prototype.getUserMedia = async () => {
        const ctx = new AudioContext()
        await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 500))])
        const osc = ctx.createOscillator()
        const dest = ctx.createMediaStreamDestination()
        osc.connect(dest)
        osc.start()
        return dest.stream
      }
    })
    await useMockNode(page, DATA)
    await page.goto('/')
    await page.waitForSelector('#app > *', { timeout: 30_000 })
    await page
      .getByRole('button', { name: 'Понятно' })
      .click({ timeout: 5_000 })
      .catch(() => {})
    await signIn(page)
    const rns = new RnsBridge(page)
    await installTauriMock(page, rns)
    await goTo(page, '/mesh?net=reticulum')
    await page.getByRole('button', { name: 'Запустить' }).click()
    await expect(page.getByText(RnsBridge.ADDRESS)).toBeVisible()

    const BOB = 'c3'.repeat(16)
    rns.emit({
      kind: 'announce',
      aspect: 'lxmf.delivery',
      dest: BOB,
      identity: 'd4'.repeat(16),
      name: 'Боб',
      hops: 1,
    })
    await page
      .getByRole('listitem')
      .filter({ hasText: 'Боб' })
      .getByRole('button', { name: 'Написать' })
      .click()

    // Голосовое от Боба (Ogg Opus, как у Sideband) — плеером, не файлом.
    const ogg = voiceAttachment(
      new Uint8Array(readFileSync('src/mesh/testdata/voice-chrome.webm'))
    )!
    rns.emit({
      kind: 'message',
      id: 'from-bob-voice',
      from: BOB,
      title: '',
      content: '',
      timestamp: 1_790_000_000,
      signed: true,
      method: 'direct',
      attachments: [
        {
          kind: 'audio',
          name: 'voice.ogg',
          mime: 'audio/ogg',
          data: Buffer.from(ogg.data).toString('base64'),
        },
      ],
    })
    await expect(page.getByRole('button', { name: 'Воспроизвести' })).toBeEnabled()

    // Своё: запись, «■» — отправить; уходит Ogg Opus в поле голоса.
    const record = page.getByRole('button', { name: 'Записать голосовое' })
    const canRecord = await page.evaluate(() =>
      ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus'].some((t) =>
        MediaRecorder.isTypeSupported(t)
      )
    )
    if (!canRecord) {
      await expect(record).toHaveCount(0)
      return
    }
    await record.click()
    await expect(page.getByText(/● 0:0\d \/ 2:00/)).toBeVisible()
    await page.waitForTimeout(1_500)
    await page.getByRole('button', { name: 'Отправить голосовое' }).click()
    await expect.poll(() => rns.sent.length).toBe(1)
    const [voice] = rns.sent[0]!.attachments!
    expect([voice!.kind, voice!.name]).toEqual(['audio', 'voice.ogg'])
    // «OggS» и «OpusHead» в начале потока.
    const bytes = Buffer.from(voice!.data, 'base64')
    expect(bytes.subarray(0, 4).toString()).toBe('OggS')
    expect(bytes.subarray(28, 36).toString()).toBe('OpusHead')
    await expect(page.getByRole('button', { name: 'Воспроизвести' })).toHaveCount(2)
  })
})

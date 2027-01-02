import { chooseOption } from './support/choose-option'
import { test, expect, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { DATA, signIn, goTo, installTauriMock, RnsBridge } from './support/mock-mesh'
import { voiceAttachment } from '../src/mesh/voice'
import { readFileSync } from 'node:fs'
import { skipWithoutWebKitMedia } from './support/webkit-media'
import { signInTestUser } from './support/designs'

// Only the recording destination receives samples. Stop the generator and
// context when the app releases the track. Playback elements stay muted.
async function syntheticMic(page: Page) {
  await page.addInitScript(() => {
    const state = { live: 0 }
    Object.assign(window, { meshTestAudio: state })
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.muted = true
      return play.call(this)
    }
    MediaDevices.prototype.getUserMedia = async () => {
      const ctx = new AudioContext()
      await ctx.resume()
      const osc = ctx.createOscillator()
      const dest = ctx.createMediaStreamDestination()
      osc.connect(dest)
      osc.start()
      const track = dest.stream.getAudioTracks()[0]!
      const stop = track.stop.bind(track)
      state.live++
      track.stop = () => {
        if (track.readyState === 'ended') return
        stop()
        osc.stop()
        osc.disconnect()
        void ctx.close().then(() => state.live--)
      }
      return dest.stream
    }
  })
}
async function verifyRecipient(page: Page, dest: string, cancel = false) {
  const confirm = page.getByRole('dialog').filter({ hasText: 'Проверьте получателя LXMF' })
  await expect(confirm).toContainText(dest)
  await confirm.getByRole('button', { name: cancel ? 'Отмена' : 'Отправить', exact: true }).click()
  await expect(confirm).toBeHidden()
}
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
    const bobRow = page.getByRole('listitem').filter({ hasText: BOB })
    await expect(bobRow).toContainText('1 хоп')
    // Еще один Боб, анонимный адрес и новые объявления сдвигают строку
    // за первую страницу. Выбираем исходного Боба по полному адресу.
    for (let i = 1; i <= 50; i++) {
      rns.emit({
        kind: 'announce',
        aspect: 'lxmf.delivery',
        dest: i.toString(16).padStart(32, '0'),
        identity: i.toString(16).padStart(32, 'a'),
        name: i === 1 ? 'Боб' : i === 2 ? null : 'Peer ' + i,
        hops: 2,
      })
    }
    const more = page.getByRole('button', { name: 'Показать еще', exact: true })
    await expect(more).toBeVisible()
    await expect(bobRow).toHaveCount(0)
    await more.click()
    await expect(page.getByRole('listitem').filter({ hasText: 'Боб' })).toHaveCount(2)
    await expect(page.getByText('2'.padStart(32, '0'), { exact: false }).first()).toBeVisible()

    // Чат: сквозное шифрование, отправка и подтверждение.
    await bobRow.getByRole('button', { name: 'Написать' }).click()
    await expect(page.getByText('сквозное шифрование Reticulum: ключи в приложении')).toBeVisible()
    const input = page.getByPlaceholder('Сообщение по радио')
    await input.fill('Привет по Reticulum')
    await input.press('Enter')
    await verifyRecipient(page, BOB, true)
    expect(rns.sent).toEqual([])
    await expect(input).toHaveValue('Привет по Reticulum')
    await input.press('Enter')
    await verifyRecipient(page, BOB)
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

    const reply = page.getByText('Слышу тебя через Reticulum', { exact: true }).last()
    await reply.click({ button: 'right' })
    await page.getByText('Удалить у меня', { exact: true }).click()
    const remove = page.getByRole('dialog').filter({ hasText: 'Уже начатая передача' })
    await remove.getByRole('button', { name: 'Удалить у меня' }).click()
    await expect(reply).toBeHidden()
    expect(rns.sent).toHaveLength(1)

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
    await verifyRecipient(page, CAROL)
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
      id: 'c4'.repeat(32),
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

    await page.getByText('Вид из окна', { exact: true }).last().click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Ответить', exact: true }).click()
    await page.getByRole('button', { name: 'Вставить текстовую цитату' }).click()
    await expect(page.getByPlaceholder('Сообщение по радио')).toHaveValue('> Вид из окна\n')

    // Свой файл: через «Прикрепить», текст из поля — подписью.
    await page.getByPlaceholder('Сообщение по радио').fill('Держи план')
    await page
      .locator('input[type="file"]:not([accept])')
      .setInputFiles({ name: 'plan.txt', mimeType: 'text/plain', buffer: Buffer.from('plan') })
    await verifyRecipient(page, BOB)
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
    await syntheticMic(page)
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

    // Chromium MeshChat sends the MediaRecorder container unchanged under 0x10.
    rns.emit({
      kind: 'message',
      id: 'ab'.repeat(32),
      from: BOB,
      title: '',
      content: '',
      timestamp: 1790000001,
      signed: true,
      method: 'direct',
      attachments: [
        {
          kind: 'audio',
          name: 'voice.webm',
          mime: 'audio/webm',
          data: readFileSync('src/mesh/testdata/voice-chrome.webm').toString('base64'),
        },
      ],
    })
    await expect(page.getByRole('button', { name: 'Воспроизвести' })).toHaveCount(2)
    for (const player of await page.getByTestId('audio-message').all()) {
      await player.getByRole('button', { name: 'Воспроизвести' }).click()
      await player.getByRole('button', { name: 'Пауза' }).click()
    }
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
    await verifyRecipient(page, BOB)
    await expect.poll(() => rns.sent.length).toBe(1)
    const [voice] = rns.sent[0]!.attachments!
    expect([voice!.kind, voice!.name]).toEqual(['audio', 'voice.ogg'])
    // «OggS» и «OpusHead» в начале потока.
    const bytes = Buffer.from(voice!.data, 'base64')
    expect(bytes.subarray(0, 4).toString()).toBe('OggS')
    expect(bytes.subarray(28, 36).toString()).toBe('OpusHead')
    await expect(page.getByRole('button', { name: 'Воспроизвести' })).toHaveCount(3)
  })
})

for (const design of ['classic', 'orbit']) {
  test(design + ' Codec2 records, cancels and decodes received LXMF locally', async ({ page }) => {
    test.setTimeout(110000)
    await syntheticMic(page)
    await useMockNode(page, DATA)
    await page.addInitScript((d) => localStorage.setItem('bastyon_design', d), design)
    await page.goto('/')
    await page.waitForSelector('#app > *', { timeout: 60000 })
    await page
      .getByRole('button', { name: 'Понятно' })
      .click({ timeout: 5000 })
      .catch(() => {})
    await signInTestUser(page)
    const rns = new RnsBridge(page)
    await installTauriMock(page, rns)
    await goTo(page, '/mesh?net=reticulum')
    await page.getByRole('button', { name: 'Запустить' }).click()
    await expect(page.getByText(RnsBridge.ADDRESS)).toBeVisible()
    const bob = 'c3'.repeat(16)
    rns.emit({
      kind: 'announce',
      aspect: 'lxmf.delivery',
      dest: bob,
      identity: 'd4'.repeat(16),
      name: 'Боб',
      hops: 1,
    })
    await page
      .getByRole('listitem')
      .filter({ hasText: 'Боб' })
      .getByRole('button', { name: 'Написать' })
      .click()
    const setFull = (full: boolean) =>
      page.evaluate(async (value) => {
        const path = '/src/features/messenger/store/messenger-store.ts'
        const store = (await import(path)).useMessengerStore()
        store.isFullScreen = value
      }, full)
    await setFull(false)
    const format = page.getByTestId('lxmf-codec')
    await expect(format).toHaveJSProperty('value', 'opus')
    await chooseOption(format, { label: 'Codec2 2400' })
    const mic = page.getByRole('button', { name: 'Записать голосовое', exact: true })
    const idle = () =>
      page.evaluate(
        () => (window as unknown as { meshTestAudio: { live: number } }).meshTestAudio.live
      )
    await mic.click()
    await expect(format).toBeDisabled()
    await page.getByRole('button', { name: 'Отменить запись' }).click()
    await expect.poll(idle).toBe(0)
    expect(rns.sent).toHaveLength(0)
    await setFull(true)
    await chooseOption(format, { label: 'Codec2 2400' })
    await mic.click()
    await expect(page.getByText(/● 0:0[1-9] \/ 2:00/)).toBeVisible()
    await page.getByRole('button', { name: 'Отправить голосовое', exact: true }).click()
    await verifyRecipient(page, bob)
    await expect.poll(() => rns.sent.length).toBe(1)
    await expect.poll(idle).toBe(0)
    const voice = rns.sent[0]!.attachments![0]!
    expect(voice).toMatchObject({ kind: 'audio', mime: 'audio/x-codec2;rate=2400' })
    const bytes = Buffer.from(voice.data, 'base64')
    expect(bytes.length % 6).toBe(0)
    expect(bytes.length).toBeGreaterThan(200)
    rns.emit({
      kind: 'message',
      id: 'ab'.repeat(32),
      from: bob,
      title: '',
      content: '',
      timestamp: Math.floor(Date.now() / 1000) + 1,
      signed: true,
      method: 'direct',
      attachments: [voice],
    })
    const players = page.getByTestId('audio-message')
    await expect(players).toHaveCount(2)
    const received = players.last()
    await received.getByRole('button', { name: 'Воспроизвести' }).click()
    await received.getByRole('button', { name: 'Пауза' }).click()
    await expect.poll(idle).toBe(0)
    expect(rns.sent).toHaveLength(1)
  })
}

import { networkInterfaces } from 'node:os'
import { test, expect, type Page, type WebSocketRoute } from '@playwright/test'
import { useMockNode, type MockNodeData } from './support/mock-node'
import { useMockPeerTube, VIDEO_URL, type MockPeerTubeOptions } from './support/mock-peertube'
import { skipFileWithoutWebKitMedia } from './support/webkit-media'

skipFileWithoutWebKitMedia()

/**
 * Плеер как у YouTube, на подменных ноде и PeerTube (ролик 30 секунд из
 * e2e/fixtures). Мышь: клик — пауза, стрелка — на 5 секунд, цифра — к доле
 * ролика, скорость — из меню. Палец: касание показывает панель, а не ставит
 * на паузу, двойное касание справа — вперёд на 10 секунд, следующее — ещё на 10.
 */

const ALICE = { address: 'PAmockAlice1111111111111111111111', name: 'tester_alice' }
const DATA: MockNodeData = {
  profiles: [ALICE],
  posts: [
    {
      txid: 'e'.repeat(64),
      address: ALICE.address,
      message: 'Ролик для проверки плеера',
      type: 'video',
      url: VIDEO_URL,
    },
  ],
  comments: [],
}

async function open(
  page: Page,
  data: MockNodeData = DATA,
  options?: MockPeerTubeOptions,
  orbit = false
) {
  await useMockNode(page, data)
  await useMockPeerTube(page, options)
  if (orbit) {
    await page.goto('/src/designs/orbit/feed.html#/')
    return
  }
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  // Чистый профиль — первый запуск: «Что нового» перекрывает страницу.
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
}

const video = (page: Page) => page.locator('video').first()
const container = (page: Page) => video(page).locator('xpath=ancestor::div[@tabindex="0"][1]')
const state = (page: Page) =>
  video(page).evaluate((v: HTMLVideoElement) => ({
    time: v.currentTime,
    paused: v.paused,
    rate: v.playbackRate,
  }))

/** Запустить ролик большой кнопкой и дождаться, пока он пойдёт. */
async function start(page: Page, tap = false) {
  const play = page.getByRole('button', { name: 'Смотреть', exact: true })
  await play.waitFor({ timeout: 20_000 })
  await play.scrollIntoViewIfNeeded()
  if (tap) await play.tap()
  else await play.click()
  await expect.poll(async () => (await state(page)).time, { timeout: 15_000 }).toBeGreaterThan(0.5)
}

test.describe('Плеер мышью', () => {
  test('клик — пауза, стрелка — на 5 секунд, цифра — к доле ролика', async ({ page }) => {
    await open(page)
    await start(page)
    await container(page).click()
    await expect.poll(async () => (await state(page)).paused).toBe(true)

    const before = (await state(page)).time
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => (await state(page)).time).toBeCloseTo(before + 5, 0)

    await page.keyboard.press('Digit5')
    await expect.poll(async () => (await state(page)).time).toBeCloseTo(15, 0)
    await expect(container(page).getByText('0:15 / 0:30')).toBeVisible()
  })

  test('полоса перемотки перематывает и не ставит на паузу, даже если отпустить над роликом', async ({
    page,
  }) => {
    await open(page)
    await start(page)
    await container(page).hover()
    const bar = container(page).getByRole('slider', { name: 'Перемотка' })
    const box = (await bar.boundingBox())!
    const y = box.y + box.height / 2
    // Пауза по щелчку срабатывает с задержкой (ждёт второго щелчка) — ждём дольше неё.
    const settle = () => page.waitForTimeout(400)

    await page.mouse.click(box.x + box.width * 0.75, y)
    await expect.poll(async () => (await state(page)).time).toBeCloseTo(22.5, 0)
    await settle()
    expect((await state(page)).paused).toBe(false)

    // Потянули ползунок назад и отпустили уже над самим роликом.
    await page.mouse.move(box.x + box.width * 0.75, y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.25, y, { steps: 5 })
    await page.mouse.move(box.x + box.width * 0.25, y - 120, { steps: 3 })
    await page.mouse.up()
    await expect.poll(async () => (await state(page)).time).toBeLessThan(12)
    await settle()
    expect((await state(page)).paused).toBe(false)

    // Щелчок по самому ролику по-прежнему ставит на паузу.
    await page.mouse.click(box.x + box.width / 2, y - 120)
    await expect.poll(async () => (await state(page)).paused).toBe(true)
  })

  test('скорость — из меню настроек, как у YouTube', async ({ page, browserName }) => {
    await open(page)
    await start(page)
    await container(page).hover()
    await container(page).getByRole('button', { name: 'Настройки' }).click()
    await page.getByRole('menuitem', { name: /Скорость/ }).click()
    const before = (await state(page)).time
    await page.getByRole('menuitemradio', { name: '1,5' }).click()
    await expect.poll(async () => (await state(page)).rate).toBe(1.5)
    await expect(page.getByRole('menu')).toHaveCount(0)
    // Выбор скорости не ставит на паузу и не сбивает ролик. WebKit сам
    // замирает на 0,1–0,3 с при любой смене playbackRate (AVFoundation, из JS
    // не обойти), поэтому ход времени меряем только в Chromium.
    await page.waitForTimeout(1000)
    const after = await state(page)
    expect(after.paused).toBe(false)
    if (browserName === 'chromium') expect(after.time - before).toBeGreaterThan(1.3)
  })
})

test.describe('Плеер пальцем', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('касание показывает панель и не ставит на паузу', async ({ page }) => {
    await open(page)
    await start(page, true)
    const box = (await container(page).boundingBox())!
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2 + 30)
    await expect(container(page).getByRole('button', { name: 'Пауза (k)' })).toBeVisible()
    expect((await state(page)).paused).toBe(false)
  })

  test('двойное касание справа — вперёд на 10 секунд, следующее — ещё на 10', async ({ page }) => {
    await open(page)
    await start(page, true)
    const box = (await container(page).boundingBox())!
    const x = box.x + box.width * 0.85
    const y = box.y + box.height / 2
    const before = (await state(page)).time
    await page.touchscreen.tap(x, y)
    await page.touchscreen.tap(x, y)
    await expect.poll(async () => (await state(page)).time).toBeGreaterThan(before + 9)
    await page.touchscreen.tap(x, y)
    await expect.poll(async () => (await state(page)).time).toBeGreaterThan(before + 19)
    await expect(container(page).getByText(/20 секунд/)).toBeVisible()
  })
})

test.describe('Просмотры', () => {
  test('видеосервер узнаёт, что ролик смотрят: первая отметка через 5 с, на паузе — тишина', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    const reports: Array<{ currentTime: number; viewEvent?: string }> = []
    await open(page)
    await page.route('**/api/peertube/video.e2e.test/api/v1/videos/e2e-video/views', (route) => {
      reports.push(route.request().postDataJSON())
      return route.fulfill({ status: 204, body: '' })
    })
    await start(page)
    await page.waitForTimeout(3_000)
    // Мелькнул — ещё не просмотр.
    expect(reports).toHaveLength(0)
    await expect.poll(() => reports.length, { timeout: 10_000 }).toBeGreaterThan(0)
    expect(reports[0]!.currentTime).toBeGreaterThanOrEqual(4)

    await container(page).click()
    await expect.poll(async () => (await state(page)).paused).toBe(true)
    const sent = reports.length
    await page.waitForTimeout(6_000)
    expect(reports).toHaveLength(sent)
  })
})

test.describe('Во весь экран', () => {
  // Ролик в середине ленты: длинные посты сверху и снизу.
  const FEED: MockNodeData = {
    profiles: [ALICE],
    posts: Array.from({ length: 14 }, (_, i) =>
      i === 7
        ? DATA.posts[0]!
        : {
            txid: String(i).padStart(2, '0').repeat(32),
            address: ALICE.address,
            message: `Пост ${i}\n` + 'Длинный текст поста. '.repeat(30),
          }
    ),
    comments: [],
  }
  const scrollY = (page: Page) => page.evaluate(() => window.scrollY)
  // Где ролик на экране: посты выше могут догрузиться и поменять высоту, пока
  // ролик во весь экран, — важно, что он остаётся на том же месте экрана.
  const playerTop = (page: Page) =>
    container(page).evaluate((el) => Math.round(el.getBoundingClientRect().top))

  test('после полного экрана лента остаётся на ролике — доиграл он или из него вышли', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await open(page, FEED)
    await start(page)
    expect(await scrollY(page)).toBeGreaterThan(1000)

    // Доиграл во весь экран — плеер выходит сам. Замер — после наведения:
    // Playwright сам докручивает до элемента.
    await container(page).hover()
    let before = await playerTop(page)
    await container(page).getByRole('button', { name: 'Полноэкранный режим' }).click()
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
    await video(page).evaluate((v: HTMLVideoElement) => {
      v.currentTime = v.duration - 1
    })
    await expect
      .poll(() => page.evaluate(() => !!document.fullscreenElement), {
        timeout: 15_000,
      })
      .toBe(false)
    await expect.poll(() => playerTop(page)).toBeCloseTo(before, -1)

    // Вышли кнопкой.
    await video(page).evaluate((v: HTMLVideoElement) => {
      v.currentTime = 2
      void v.play()
    })
    await container(page).hover()
    before = await playerTop(page)
    await container(page).getByRole('button', { name: 'Полноэкранный режим' }).click()
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
    await page.mouse.move(300, 300)
    await page.getByRole('button', { name: 'Выход из полноэкранного режима' }).click()
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
    await expect.poll(() => playerTop(page)).toBeCloseTo(before, -1)
  })
})

async function showStats(client: Page) {
  await container(client).hover()
  await container(client).locator('[data-settings-toggle]:visible').click()
  await client.getByRole('menuitem', { name: 'Статистика воспроизведения' }).click()
}
const counter = (client: Page, name: string) =>
  client
    .getByText(name, { exact: true })
    .and(client.locator('dt'))
    .locator('xpath=following-sibling::dd[1]')

for (const failure of ['tracker', 'hash table']) {
  test('P2P: plays from the server with an unavailable ' + failure, async ({ page }) => {
    const tracker = 'wss://tracker.e2e.test/socket'
    let trackerAttempts = 0
    await page.routeWebSocket(tracker, (socket) => {
      trackerAttempts++
      socket.close()
    })
    await open(page, DATA, { hls: true, peerTracker: tracker })
    let hashRequests = 0
    if (failure === 'hash table') {
      await page.route('**/hashes.json', (route) => {
        hashRequests++
        return route.abort()
      })
    }
    await start(page)
    await showStats(page)
    await expect(counter(page, 'С сервера')).toHaveText(/^[1-9]/)
    await expect.poll(async () => (await state(page)).time).toBeGreaterThan(4)
    await expect(counter(page, 'От пиров')).toHaveText(/^0/)
    if (failure === 'tracker') expect(trackerAttempts).toBeGreaterThan(0)
    else expect(hashRequests).toBeGreaterThan(0)
  })
}

for (const { invalidPeerData, orbit } of [
  { invalidPeerData: false, orbit: false },
  { invalidPeerData: true, orbit: false },
  { invalidPeerData: false, orbit: true },
]) {
  const title = invalidPeerData
    ? 'поврежденный сегмент заменяется по HTTP'
    : 'два зрителя получают и раздают проверенные сегменты'
  test('P2P: ' + title + (orbit ? ' (Classic -> Orbit)' : ''), async ({ browser, page }) => {
    test.skip(
      !(await page.evaluate(
        () =>
          typeof RTCPeerConnection !== 'undefined' &&
          ('MediaSource' in window || 'ManagedMediaSource' in window)
      )),
      'Requires WebRTC and MediaSource'
    )
    test.setTimeout(90000)
    const tracker = 'wss://tracker.e2e.test/socket'
    const clients = new Map<string, WebSocketRoute>()
    const receiver = await browser.newPage({ locale: 'ru-RU' })
    async function prepare(client: Page) {
      // На неизвестной сети раздача по умолчанию закрыта. Получатель может только скачивать.
      await client.addInitScript(
        (type) => {
          Object.defineProperty(navigator, 'connection', {
            configurable: true,
            value: Object.assign(new EventTarget(), { type }),
          })
        },
        client === page ? 'wifi' : 'cellular'
      )
      await client.addInitScript(() => {
        // Both browsers are on the same host. No external STUN service is needed.
        window.RTCPeerConnection = class extends RTCPeerConnection {
          constructor() {
            super({ iceServers: [] })
          }
        }
      })
      await client.routeWebSocket(tracker, (socket) => {
        socket.onMessage((raw) => {
          const message = JSON.parse(String(raw))
          // Both isolated browsers run on this machine. Resolve mDNS candidates
          // locally even on CI runners without multicast DNS.
          const description = message.answer ?? message.offers?.[0]?.offer
          if (description) {
            const ips = Object.values(networkInterfaces())
              .flat()
              .filter((net) => net?.family === 'IPv4')
              .map((net) => net!.address)
            description.sdp = description.sdp.replace(
              /^a=candidate:[^\r\n]+\.local [^\r\n]+/gm,
              (line: string) => ips.map((ip) => line.replace(/[^ ]+\.local/, ip)).join('\r\n')
            )
          }
          if (message.event === 'stopped') {
            clients.delete(message.info_hash + message.peer_id)
          } else if (message.answer) {
            clients.get(message.info_hash + message.to_peer_id)?.send(JSON.stringify(message))
          } else if (message.offers?.length) {
            const other = [...clients.entries()].find(
              ([id]) =>
                id.startsWith(message.info_hash) && id !== message.info_hash + message.peer_id
            )?.[1]
            clients.set(message.info_hash + message.peer_id, socket)
            other?.send(
              JSON.stringify({
                action: 'announce',
                peer_id: message.peer_id,
                info_hash: message.info_hash,
                ...message.offers[0],
              })
            )
          }
        })
      })
      await open(
        client,
        DATA,
        {
          hls: true,
          peerTracker: tracker,
          invalidateHashes: invalidPeerData && client === receiver,
        },
        orbit && client === receiver
      )
    }
    try {
      // An old opt-out from a previous version must not disable automatic exchange.
      await receiver.addInitScript(() => localStorage.setItem('video:peer-sharing', '0'))
      await Promise.all([prepare(page), prepare(receiver)])
      await start(page)
      await expect.poll(() => clients.size, { timeout: 15000 }).toBe(1)
      await showStats(page)
      await start(receiver)
      await showStats(receiver)
      await expect(counter(page, 'Отдано пирам')).toHaveText(/^[1-9]/, { timeout: 15000 })
      if (invalidPeerData) {
        await expect.poll(async () => (await state(receiver)).time).toBeGreaterThan(4)
        await expect(counter(receiver, 'От пиров')).toHaveText(/^0/)
        await expect(counter(receiver, 'С сервера')).toHaveText(/^[1-9]/)
      } else {
        await expect(counter(receiver, 'От пиров')).toHaveText(/^[1-9]/)
      }
      await expect(counter(receiver, 'Отдано пирам')).toHaveText(/^0/)
      const choices = receiver.getByTestId('player-settings').getByRole('menuitemcheckbox')
      await expect(choices).toHaveCount(orbit ? 1 : 0)
      if (orbit) await expect(choices).toHaveAccessibleName('Показывать источник на видео')
      await expect.poll(async () => (await state(receiver)).paused).toBe(false)
    } finally {
      await receiver.close()
    }
  })
}

test('статистика MP4 показывает сервер и отсутствие измерений', async ({ page }) => {
  await open(page)
  await start(page)
  await container(page).hover()
  await container(page).locator('[data-settings-toggle]:visible').click()
  await page.getByRole('menuitem', { name: 'Статистика воспроизведения' }).click()
  const panel = page.getByTestId('player-settings')
  await expect(panel.locator('dd').first()).toHaveText('С сервера')
  await expect(panel.locator('dd').nth(1)).toHaveText('Нет данных')
  await expect(panel.getByRole('menuitemcheckbox')).toHaveCount(0)
})

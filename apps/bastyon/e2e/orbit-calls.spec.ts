import { chooseOption } from './support/choose-option'
import { test, expect, type Page } from '@playwright/test'
import { seed, row, id, input } from './support/orbit-room'
import { win } from './support/orbit-messenger'
import { patchStore } from './support/orbit-store'

test.use({ locale: 'ru-RU' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const panel = (page: Page) => page.getByTestId('call-panel')
const direct = { kind: 'direct', local: 'host', remote: 'srflx' }
const relay = { kind: 'turn', local: 'relay', remote: 'host' }
// Replace snapshots like the real WebRTC monitor. Pinia object patches deep-merge shallow refs.
const patch = (page: Page, data: Record<string, unknown>) =>
  page.evaluate((values) => {
    const app = document.querySelector('#app') as unknown as TestApp
    Object.assign(app.__vue_app__.config.globalProperties.$pinia._s.get('audioCall')!, values)
  }, data)
type Store = Record<string, unknown>
type TestApp = {
  __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, Store> } } } }
}
async function setup(page: Page, width: number, mode = 'dial') {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = async () => {}
  })
  await seed(page, width)
  await page.evaluate(
    ({ id, mode }) => {
      const app = document.querySelector('#app') as unknown as TestApp
      const stores = app.__vue_app__.config.globalProperties.$pinia._s
      const c = stores.get('audioCall')!
      const body = document.body.dataset
      const current = () => {
        void c.revision
        return mode === 'missed' ? 'dial' : mode
      }
      c.action = (room: string) => (room === id ? current() : null)
      c.peer = () => ({ mine: current() === 'dial' })
      c.history = () => [{ id: 'old', direction: 'inbound', result: 'missed', time: Date.now() }]
      c.markViewed = () => {
        body.viewed = 'yes'
        c.revision = Number(c.revision) + 1
      }
      c.rowAction = (room: string) =>
        room === id &&
        (current() === 'allow'
          ? 'access'
          : mode === 'missed' && !body.viewed
            ? 'history'
            : undefined)
      c.permission = async (_room: string, choice: string) => {
        body.choice = choice
        mode = choice === 'allow' ? 'dial' : 'request'
        c.revision = Number(c.revision) + 1
      }
      c.dial = () => {
        Object.assign(c, {
          call: { roomId: id, callId: 'one' },
          peerName: 'Пилот',
          phase: 'outgoing',
        })
      }
      c.end = () => {
        c.call = null
        c.notice = 'ended'
      }
      c.toggleMute = () => {
        c.muted = !c.muted
      }
      c.answer = () => {
        c.phase = 'connected'
      }
    },
    { id, mode }
  )
}
test('Запрос в списке, согласие без автодозвона, отзыв через меню комнаты', async ({ page }) => {
  await setup(page, 320, 'allow')
  await page.getByTestId('call-shortcut').click()
  const access = page.getByRole('dialog', { name: 'Доступ к звонкам' })
  await expect(access).toBeVisible()
  await access.getByRole('button', { name: 'Разрешить звонки' }).click()
  await expect(panel(page)).toHaveCount(0)
  await expect(page.getByTestId('chat-phone')).toHaveAccessibleName('Позвонить')
  await button(page, 'Действия с чатом').last().click()
  await page.getByRole('menuitem', { name: 'Доступ к звонкам' }).click()
  await button(page, 'Отозвать разрешение').click()
  await expect(page.locator('body')).toHaveAttribute('data-choice', 'revoke')
  await expect(page.getByTestId('chat-phone')).toHaveAccessibleName('Запросить звонки')
})
test('Пропущенный вызов открывает журнал, просмотр снимает отметку', async ({ page }) => {
  await setup(page, 390, 'missed')
  await page.getByTestId('call-shortcut').click()
  await expect(page.getByRole('dialog').last()).toContainText('Пропущенный звонок')
  await expect(page.locator('body')).toHaveAttribute('data-viewed', 'yes')
  await page.keyboard.press('Escape')
  await expect(input(page)).toBeVisible()
})
test('Прямой маршрут и TURN в обоих направлениях, восстановление и переключение режима', async ({
  page,
}) => {
  await setup(page, 1440)
  await row(page).click()
  await page.getByTestId('chat-phone').click()
  await expect(panel(page)).toContainText('Вызываем')
  await patch(page, {
    phase: 'connected',
    elapsed: 125,
    routes: { sending: direct, receiving: direct },
  })
  await expect(page.getByTestId('call-route')).toContainText('Напрямую')
  await button(page, 'Выключить микрофон').click()
  await expect(button(page, 'Включить микрофон')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Полноэкранный режим').click()
  await expect(win(page).getByTestId('call-panel')).toBeVisible()
  await patch(page, { phase: 'recovering', routes: null })
  await expect(panel(page)).toContainText('Восстанавливаем связь')
  await expect(page.getByTestId('call-route')).toHaveCount(0)
  await patch(page, {
    phase: 'connected',
    routes: { sending: relay, receiving: direct },
    metrics: { sending: { rttMs: 70, relayProtocol: 'udp' }, receiving: {} },
    transitions: [
      { time: 0, sending: 'direct', receiving: 'direct' },
      { time: 123, sending: 'turn', receiving: 'direct' },
    ],
  })
  await page.getByTestId('call-route').click()
  const details = page.getByTestId('call-paths')
  await expect(details).toContainText('Отправка - Через TURN')
  await expect(details).toContainText('Прием - Напрямую')
  await expect(details).toContainText('RTT 70')
  await expect(details).toContainText('TURN udp')
  await expect(details).toContainText('Matrix')
  await page.setViewportSize({ width: 320, height: 700 })
  await expect(details).toBeVisible()
  expect(await details.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await page.keyboard.press('Escape')
  await patch(page, { routes: { sending: relay, receiving: relay } })
  await expect(page.getByTestId('call-route')).toContainText('Через TURN')
  await win(page).getByRole('button', { name: 'Закрыть', exact: true }).first().click()
  await expect(panel(page)).toHaveAttribute('data-floating', 'true')
  await button(page, 'Завершить').click()
  await expect(panel(page)).toContainText('Разговор завершен')
})
test('Входящий вызов при закрытом чате, ответ, потеря микрофона и выход', async ({ page }) => {
  await setup(page, 390)
  await patchStore(page, 'messenger-ui', { isFullScreen: false, isOpen: false })
  await expect(win(page)).toHaveCount(0)
  await patch(page, {
    call: { roomId: id, callId: 'incoming' },
    incoming: true,
    phase: 'incoming',
    peerName: 'Пилот',
  })
  await expect(panel(page)).toContainText('Входящий звонок')
  await button(page, 'Ответить').click()
  await expect(panel(page)).toContainText('Идет разговор')
  await patch(page, { micLost: true })
  await expect(button(page, 'Подключить микрофон')).toBeVisible()
  await patchStore(page, 'auth', { isAuthenticated: false, address: null })
  await expect(panel(page)).toHaveCount(0)
})
test('Перемещение за заголовок, размер мышью и клавиатурой, границы, сброс', async ({ page }) => {
  await setup(page, 1440)
  const box = async () => (await win(page).boundingBox())!
  const initial = await box()
  const drag = async (x: number, y: number, dx: number, dy: number) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 6 })
    await page.mouse.up()
  }
  await drag(initial.x + 60, initial.y + 30, -120, -70)
  expect((await box()).x).toBeCloseTo(initial.x - 120, 0)
  const handle = page.getByTestId('widget-resize')
  const corner = (await handle.boundingBox())!
  await drag(corner.x + 12, corner.y + 12, -100, 0)
  expect((await box()).width).toBeCloseTo(initial.width + 100, 0)
  await handle.press('ArrowLeft')
  expect((await box()).width).toBeCloseTo(initial.width + 120, 0)
  // Дожидаемся каждой смены раскладки, включая возврат из полноэкранного режима.
  await page.setViewportSize({ width: 820, height: 620 })
  await expect.poll(async () => (await box()).width).toBeLessThan(initial.width + 120)
  const reduced = await box()
  expect(reduced.y).toBeGreaterThanOrEqual(0)
  expect(reduced.y + reduced.height).toBeLessThanOrEqual(620)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(handle).toHaveCount(0)
  await page.setViewportSize({ width: 1440, height: 844 })
  await expect(handle).toBeVisible()
  await expect.poll(async () => (await box()).width).toBeCloseTo(initial.width + 120, 0)
  await handle.dblclick()
  await expect.poll(async () => (await box()).width).toBe(initial.width)
  expect((await box()).x).toBeCloseTo(initial.x, 0)
})

test('Один аудиопоток после закрытия окна, смена выхода и возврат из фона без звука', async ({
  page,
}) => {
  await setup(page, 1440)
  await row(page).click()
  await page.getByTestId('chat-phone').click()
  await page.evaluate(() => {
    const app = document.querySelector('#app') as unknown as TestApp
    const calls = app.__vue_app__.config.globalProperties.$pinia._s.get('audioCall')!
    const devices = Object.assign(new EventTarget(), {
      enumerateDevices: async () => [
        { kind: 'audiooutput', deviceId: 'headset', label: 'Гарнитура' },
      ],
    })
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: devices })
    let sink = ''
    Object.defineProperties(HTMLMediaElement.prototype, {
      sinkId: { configurable: true, get: () => sink },
      setSinkId: {
        configurable: true,
        value: async (id: string) => {
          sink = id
          document.body.dataset.sink = id
        },
      },
    })
    // Empty stream and simulated playback keep this test silent on both browser engines.
    HTMLMediaElement.prototype.play = async function () {
      if (this.srcObject instanceof MediaStream)
        document.body.dataset.plays = String(Number(document.body.dataset.plays || 0) + 1)
    }
    calls.phase = 'connected'
    calls.stream = new MediaStream()
  })
  const playing = () =>
    page
      .locator('audio')
      .evaluateAll((els) => els.filter((el) => (el as HTMLAudioElement).srcObject).length)
  await expect(page.locator('body')).toHaveAttribute('data-plays', '1')
  await page.getByTestId('call-route').click()
  const select = page.getByTestId('call-paths').getByRole('combobox')
  await chooseOption(select, 'headset')
  await expect(page.locator('body')).toHaveAttribute('data-sink', 'headset')
  await page.keyboard.press('Escape')
  await button(page, 'Полноэкранный режим').click()
  await win(page).getByRole('button', { name: 'Закрыть', exact: true }).first().click()
  await expect(panel(page)).toHaveAttribute('data-floating', 'true')
  expect(await playing()).toBe(1)
  const before = Number(await page.locator('body').getAttribute('data-plays'))
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')))
  await expect
    .poll(async () => Number(await page.locator('body').getAttribute('data-plays')))
    .toBeGreaterThan(before)
  await button(page, 'Завершить').click()
  await patch(page, { stream: null })
  await expect.poll(playing).toBe(0)
})

import { expect, test, type Page } from '@playwright/test'
import { newAccounts, openChatWith, send, signedIn } from './support/live-matrix'
import { pair } from './support/mesh-pair'
import { splitForMesh } from '../src/mesh/text'

const base = process.env.E2E_SYNAPSE_URL
test.skip(
  !base || process.env.E2E_MESH_LAB !== '1',
  'Run scripts/test-mesh-history.py --pair with a local Synapse'
)
test.use({ baseURL: base, locale: 'ru-RU', actionTimeout: 15000 })
const nets = ['lxmf', 'meshcore', 'meshtastic'] as const
const input = (p: Page) => p.getByPlaceholder('Введите сообщение...')
const state = (p: Page) =>
  p.evaluate(async () => {
    const path = '/src/features/messenger/store/messenger-store.ts'
    const s = (await import(path)).useMessengerStore()
    return {
      rooms: s.dialogs.map((d: { id: string }) => d.id),
      chat: s.activeChatId,
      sync: s.syncState,
      texts: s.activeMessages.map((m: { text: string }) => m.text),
      nets: s.activeMeshRoute?.nets,
      net: s.activeMeshRoute?.net,
    }
  })

test('two clean clients keep one encrypted room across a local network outage', async ({
  browser,
}) => {
  test.setTimeout(240000)
  const loopback = /^http:\/\/127\.0\.0\.1:\d+$/
  if (!base || !loopback.test(base) || !loopback.test(process.env.MATRIX_PROXY_TARGET ?? ''))
    throw Error('local lab only')
  const [alice, bob] = await newAccounts(browser, 2)
  const data = {
    profiles: [
      { address: alice!.address, name: 'north_lab', k: alice!.keys },
      { address: bob!.address, name: 'southern_lab', k: bob!.keys },
    ],
    posts: [],
    comments: [],
  }
  const a = await signedIn(browser, alice!, data)
  const b = await signedIn(browser, bob!, data)
  const join = pair()
  const sent: string[] = []
  for (const p of [a, b])
    p.context().on('request', (req) => {
      if (req.url().includes('/send/m.room.message/')) sent.push(req.postDataJSON().msgtype)
    })
  try {
    await openChatWith(a, bob!, true)
    await send(a, 'Старт')
    await expect(a.getByTitle(/^(Прочитано|Отправлено, ещё не прочитано)$/).last()).toBeVisible({
      timeout: 30000,
    })
    await openChatWith(b, alice!, false, { invited: true })
    await expect.poll(async () => (await state(b)).texts, { timeout: 30000 }).toContain('Старт')
    await send(b, 'Принято')
    await expect.poll(async () => (await state(a)).texts, { timeout: 20000 }).toContain('Принято')
    const room = (await state(a)).chat
    const connect = await join(a, b)
    for (const net of nets) await connect(net)
    await a.getByRole('button', { name: 'Прикрепить', exact: true }).click()
    await a.getByText('Мои адреса в mesh-сетях').click()
    await expect.poll(() => state(b), { timeout: 15000 }).toMatchObject({ chat: room, nets })
    await b.getByRole('button', { name: /Поделиться своими адресами/ }).click()
    await expect.poll(() => state(a), { timeout: 15000 }).toMatchObject({ chat: room, nets })
    expect(sent).toEqual(Array(4).fill('m.encrypted'))
    await a.getByRole('button', { name: 'Через mesh-сеть', exact: true }).click()
    await input(a).fill('Вручную')
    await input(a).press('Enter')
    await expect.poll(async () => (await state(b)).texts).toContain('Вручную')
    await a.getByRole('button', { name: 'Через сервер', exact: true }).click()
    for (const net of nets) await connect(net, false)
    async function restart(p: Page, design: string) {
      const cold = await p.context().newPage()
      await p.close()
      await cold.route('**/_matrix/**', (r) => r.abort())
      await cold.addInitScript((d) => {
        localStorage.setItem('bastyon_design', d)
        if (d === 'orbit')
          Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
      }, design)
      await cold.goto('/', { waitUntil: 'domcontentloaded' })
      await cold.waitForSelector('#app > *', { state: 'attached' })
      await expect
        .poll(() => state(cold), { timeout: 20000 })
        .toMatchObject({ rooms: [room], sync: 'ERROR' })
      await cold.evaluate(async (id) => {
        const path = '/src/features/messenger/store/messenger-store.ts'
        const s = (await import(path)).useMessengerStore()
        await s.openMessenger()
        await s.openChat(id)
      }, room)
      await expect(cold.getByText(/Нет связи с сервером. Запустите/)).toBeVisible()
      await expect.poll(async () => (await state(cold)).texts).toContain('Вручную')
      return cold
    }
    const [left, right] = await Promise.all([restart(a, 'classic'), restart(b, 'orbit')])
    const toggle = await join(left, right)
    await input(left).fill('Первая отправка')
    await input(left).press('Enter')
    await expect(input(left)).toHaveValue('Первая отправка')
    for (const net of [...nets].reverse()) await toggle(net)
    await expect(input(left)).toHaveValue('Первая отправка')
    for (const net of nets) {
      for (const p of [left, right])
        await expect.poll(() => state(p)).toMatchObject({ rooms: [room], net })
      const value =
        net === 'lxmf' ? 'Первая отправка' : ('Длинное сообщение ' + net + ' ').repeat(8).trim()
      if (net !== 'lxmf') await input(left).fill(value)
      await input(left).press('Enter')
      const parts = splitForMesh(value, net === 'meshcore' ? 160 : 200)!
      await expect
        .poll(async () => (await state(right)).texts.slice(-parts.length), { timeout: 20000 })
        .toEqual(parts)
      await input(right).fill('Ответ ' + net)
      await input(right).press('Enter')
      await expect
        .poll(async () => (await state(left)).texts, { timeout: 15000 })
        .toContain('Ответ ' + net)
      await toggle(net, false)
    }
    expect(sent).toHaveLength(4)
    for (const p of [left, right]) {
      // Restart with the original local server and no bridge. No archived
      // payload may be uploaded or shown in a separate network thread.
      const restored = await p.context().newPage()
      await p.close()
      await restored.goto('/', { waitUntil: 'domcontentloaded' })
      await restored.waitForSelector('#app > *', { state: 'attached' })
      await expect
        .poll(() => state(restored), { timeout: 30000 })
        .toMatchObject({ rooms: [room], sync: 'SYNCING' })
      await restored.evaluate(async (id) => {
        const path = '/src/features/messenger/store/messenger-store.ts'
        const s = (await import(path)).useMessengerStore()
        await s.openMessenger()
        await s.openChat(id)
      }, room)
      await expect
        .poll(async () => (await state(restored)).texts, { timeout: 20000 })
        .toEqual(
          expect.arrayContaining([
            'Старт',
            'Принято',
            'Вручную',
            'Первая отправка',
            ...nets.map((n) => 'Ответ ' + n),
          ])
        )
      const texts = (await state(restored)).texts
      expect(new Set(texts).size).toBe(texts.length)
      expect(sent).toHaveLength(4)
    }
  } finally {
    await Promise.all([a.context().close(), b.context().close()])
  }
})

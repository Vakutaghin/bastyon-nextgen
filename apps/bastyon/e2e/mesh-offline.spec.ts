import { test, expect, type Page } from '@playwright/test'
import { signMeshtasticBinding } from '../src/mesh/binding'
import { contact, MeshMatrix, openRoom, room } from './support/mesh-matrix'
import { attachPeer, meshPeer } from './support/mesh-peer'

async function view(page: Page) {
  return page.evaluate(async () => {
    const path = '/src/features/messenger/store/messenger-store.ts'
    const store = (await import(path)).useMessengerStore()
    return {
      sync: store.syncState,
      dialogs: store.dialogs.map(
        (d: { id: string; unreadCount: number; lastMessage?: { text: string } }) => [
          d.id,
          d.unreadCount,
          d.lastMessage?.text,
        ]
      ),
      messages: store.activeMessages.map((m: { text: string }) => m.text),
      loading: store.isMessagesLoading,
    }
  })
}

async function closeRoom(page: Page) {
  await page.evaluate(async () => {
    const path = '/src/features/messenger/store/messenger-store.ts'
    ;(await import(path)).useMessengerStore().closeWidget()
  })
}

for (const design of ['classic', 'orbit']) {
  for (const net of ['lxmf', 'meshcore', 'meshtastic'] as const) {
    test(design + ' cold start over ' + net, async ({ page, context, browserName }) => {
      test.setTimeout(120000)
      const peer = await meshPeer(net)
      const matrix = new MeshMatrix(peer.binding)
      try {
        await matrix.firstStart(page)
        matrix.online = false
        await page.close()
        const initialLogins = matrix.logins
        const cold = await context.newPage()
        await matrix.attach(cold)
        const offline = (design === 'orbit') !== (browserName === 'webkit')
        await cold.addInitScript(
          ({ design, offline }) => {
            localStorage.setItem('bastyon_design', design)
            if (offline)
              Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
          },
          { design, offline }
        )
        cold.setDefaultTimeout(15000)
        await cold.goto('/', { waitUntil: 'domcontentloaded' })
        await cold.waitForSelector('#app > *', { state: 'attached' })
        await expect
          .poll(() => view(cold))
          .toMatchObject({ sync: 'ERROR', dialogs: [[room, 0, 'Network address']] })
        expect(matrix.logins > initialLogins).toBe(!offline)
        const radio = await attachPeer(cold, peer)
        await openRoom(cold)
        await expect(cold.getByText(/Нет связи с сервером. Запустите/)).toBeVisible()
        const input = cold.getByPlaceholder('Введите сообщение...')
        const text = 'Local test'
        await input.fill(text)
        await input.press('Enter')
        await expect(input).toHaveValue(text)
        await radio.connect()
        await expect(cold.getByText(new RegExp('сообщения уйдут через ' + peer.name))).toBeVisible()
        const draftBar = cold.getByTestId('route-draft')
        await expect(draftBar).toContainText(
          net === 'lxmf' ? '8000' : net === 'meshcore' ? '160' : '200'
        )
        await expect(cold.getByRole('button', { name: 'Прикрепить', exact: true })).toHaveCount(
          net === 'lxmf' ? 1 : 0
        )
        await expect(
          cold.getByRole('button', { name: 'Записать голосовое', exact: true })
        ).toHaveCount(net === 'lxmf' ? 1 : 0)
        radio.failOnce()
        await input.press('Enter')
        await expect(cold.getByText(text, { exact: true }).first()).toBeVisible()
        const retry =
          design === 'classic'
            ? cold.getByTestId('retry-send')
            : cold
                .getByTestId('orbit-messenger')
                .getByRole('button', { name: 'Повторить', exact: true })
        await expect(retry).toBeVisible({ timeout: 15000 })
        expect(peer.received()).toEqual([])
        await retry.click()
        // A bridge write error cannot prove that nothing reached the device.
        const prompt = cold.getByRole('dialog').filter({ hasText: 'Повтор может создать копию' })
        await expect(prompt).toBeVisible()
        expect(peer.received()).toEqual([])
        await prompt.getByRole('button', { name: 'Повторить', exact: true }).click()
        await expect.poll(peer.received, { timeout: 15000 }).toEqual([text])
        if (offline) await closeRoom(cold)
        await peer.reply('Local reply')
        if (offline) {
          await expect.poll(() => view(cold)).toMatchObject({ dialogs: [[room, 1, 'Local reply']] })
          await openRoom(cold)
        }
        await expect
          .poll(() => view(cold))
          .toMatchObject({
            messages: [text, 'Local reply'],
            loading: false,
            dialogs: [[room, 0, 'Local reply']],
          })
        expect(matrix.sent).toEqual([])
        // The offline restart must read IndexedDB, even without an active bridge.
        await cold.reload({ waitUntil: 'domcontentloaded' })
        await cold.waitForSelector('#app > *', { state: 'attached' })
        await expect
          .poll(() => view(cold))
          .toMatchObject({ sync: 'ERROR', dialogs: [[room, 0, 'Local reply']] })
        await openRoom(cold)
        await expect
          .poll(() => view(cold))
          .toMatchObject({ messages: [text, 'Local reply'], loading: false })
        matrix.online = true
        await cold.evaluate(async (offline) => {
          if (offline) {
            Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
            window.dispatchEvent(new Event('online'))
            return
          }
          const path = '/src/features/messenger/store/messenger-store.ts'
          ;(await import(path)).useMessengerStore().retrySync()
        }, offline)
        await expect
          .poll(() => view(cold), { timeout: 15000 })
          .toMatchObject({
            sync: 'SYNCING',
            loading: false,
            messages: ['Network address', text, 'Local reply'],
            dialogs: [[room, 0, 'Local reply']],
          })
        expect(matrix.sent).toEqual([])
        await closeRoom(cold)
        await openRoom(cold)
        await expect
          .poll(() => view(cold))
          .toMatchObject({ loading: false, messages: ['Network address', text, 'Local reply'] })
        await input.fill('Next on Matrix')
        await input.press('Enter')
        await expect.poll(() => matrix.sent.length, { timeout: 15000 }).toBe(1)
        expect(peer.received()).toEqual([text])
        expect(JSON.parse(matrix.sent[0]!)).toMatchObject({ msgtype: 'm.encrypted' })
      } finally {
        await peer.close()
      }
    })
  }
}

test('a forced mesh route cannot fall back to Matrix after disconnect', async ({ page }) => {
  test.setTimeout(90000)
  const peer = await meshPeer('lxmf')
  const matrix = new MeshMatrix(peer.binding)
  await matrix.firstStart(page)
  const radio = await attachPeer(page, peer)
  await radio.connect()
  await page.getByRole('button', { name: 'Через mesh-сеть', exact: true }).click()
  const input = page.getByPlaceholder('Введите сообщение...')
  await input.fill('Stay local')
  await input.press('Enter')
  await expect.poll(peer.received).toEqual(['Stay local'])
  await page.evaluate(async () => {
    const path = '/src/mesh/store/reticulum-store.ts'
    await (await import(path)).useReticulumStore().stop()
  })
  await expect(page.getByText(/Сначала запустите Reticulum/)).toBeVisible()
  await input.fill('Keep draft')
  await input.press('Enter')
  await expect(input).toHaveValue('Keep draft')
  await page.getByRole('button', { name: 'Через сервер', exact: true }).click()
  await expect(input).toHaveValue('Keep draft')
  expect(matrix.sent).toEqual([])
})

for (const design of ['classic', 'orbit']) {
  test(design + ' keeps the LXMF file and caption when switching to Matrix', async ({ page }) => {
    test.setTimeout(90000)
    const peer = await meshPeer('lxmf')
    const matrix = new MeshMatrix(peer.binding)
    await matrix.firstStart(page)
    if (design === 'orbit') {
      await page.evaluate(() => localStorage.setItem('bastyon_design', 'orbit'))
      await matrix.attach(page)
      await page.reload()
      await page.waitForSelector('#app > *', { state: 'attached' })
      await expect.poll(() => view(page), { timeout: 20000 }).toMatchObject({ sync: 'SYNCING' })
      await openRoom(page)
    }
    page.setDefaultTimeout(12000)
    const radio = await attachPeer(page, peer)
    await radio.connect()
    const toggle = page.getByRole('button', { name: 'Через mesh-сеть', exact: true })
    await toggle.click()
    const draft = page.getByTestId('route-draft')
    const input = page.getByPlaceholder('Введите сообщение...')
    await input.fill('Привет')
    await expect(draft).toContainText('12 / 8000')
    await page.getByRole('button', { name: 'Прикрепить', exact: true }).click()
    await expect(page.getByText('Отправить PKOIN', { exact: true })).toHaveCount(0)
    const chosen = page.waitForEvent('filechooser')
    await page
      .getByRole(design === 'classic' ? 'button' : 'menuitem', { name: 'Файл', exact: true })
      .click()
    await (
      await chosen
    ).setFiles({ name: 'hello.txt', mimeType: 'text/plain', buffer: Buffer.from('ok') })
    await expect(draft).toContainText('hello.txt')
    await page.getByRole('button', { name: 'Через сервер', exact: true }).click()
    await input.press('Enter')
    await expect(input).toHaveValue('Привет')
    await expect(draft).toContainText('hello.txt')
    await toggle.click()
    await input.press('Enter')
    await expect.poll(peer.received).toEqual(['Привет'])
    await expect(input).toHaveValue('')
    expect(peer.files?.()).toMatchObject([{ kind: 'file', name: 'hello.txt', data: 'b2s=' }])
    await expect(draft).not.toContainText('hello.txt')
    expect(matrix.sent).toEqual([])
    const menuFor = (text: string) =>
      page
        .locator('[data-message-id]')
        .filter({ hasText: text })
        .first()
        .getByTestId('message-actions')
    const reply = page.getByRole(design === 'classic' ? 'menuitem' : 'button', {
      name: 'Ответить',
      exact: true,
    })
    await menuFor('Network address').click()
    await reply.click()
    await draft.getByText('Вставить текстовую цитату').click()
    await expect(input).toHaveValue('> Network address\n')
    await input.fill('')
    await peer.reply('LXMF source')
    await menuFor('LXMF source').click()
    await reply.click()
    await draft.getByText('Вставить текстовую цитату').click()
    await expect(input).toHaveValue('> LXMF source\n')
    await input.fill('')
    await menuFor('LXMF source').click()
    await reply.click()
    await input.fill('Native answer')
    await input.press('Enter')
    const hash = 'be'.repeat(32)
    await expect
      .poll(() => peer.relations?.())
      .toEqual([{ kind: 'reply', target: hash, quote: 'LXMF source' }])
    await expect(page.getByTestId('reply-quote').first()).toContainText('LXMF source')
    await menuFor('LXMF source').click()
    const reactions =
      design === 'classic'
        ? page.getByTestId('message-menu-reactions')
        : page.getByRole('dialog').locator('.reactions')
    await reactions.getByRole('button').first().click()
    await expect
      .poll(() => peer.relations?.())
      .toEqual([
        { kind: 'reply', target: hash, quote: 'LXMF source' },
        { kind: 'reaction', target: hash },
      ])
    const panel = page.getByTestId('mesh-addresses')
    await panel.locator('summary').click()
    await expect(panel).toContainText(peer.binding.dest)
    await panel.getByText('Забыть на устройстве').click()
    await panel.getByText('Подтвердить').click()
    await expect(panel).not.toContainText(peer.binding.dest)
    await input.fill('no fallback')
    await input.press('Enter')
    await expect(input).toHaveValue('no fallback')
    expect(matrix.sent).toEqual([])
  })
}

test('shares and revokes a single radio address through encrypted Matrix without Reticulum', async ({
  page,
}) => {
  test.setTimeout(90000)
  const peer = await meshPeer('meshtastic')
  try {
    const matrix = new MeshMatrix(peer.binding)
    await matrix.firstStart(page)
    const radio = await attachPeer(page, peer)
    await radio.connect()
    page.setDefaultTimeout(15000)
    await page.getByRole('button', { name: /Поделиться своими адресами/ }).click()
    const panel = page.getByTestId('mesh-addresses')
    await panel.locator('summary').click()
    await panel.getByText('Отозвать через Matrix').click()
    await panel.getByText('Подтвердить').click()
    await expect.poll(() => matrix.sent.length).toBe(2)
    await expect(panel).toContainText('Отзыв отправлен, жду подтверждения собеседника')
    expect(matrix.sent.every((s) => JSON.parse(s).msgtype === 'm.encrypted')).toBe(true)
    expect(peer.received()).toEqual([])
  } finally {
    await peer.close()
  }
})

test('a signed withdrawal wins over a replay and blocks sending offline', async ({ page }) => {
  test.setTimeout(90000)
  const peer = await meshPeer('lxmf')
  const matrix = new MeshMatrix(peer.binding, true)
  await matrix.firstStart(page)
  const radio = await attachPeer(page, peer)
  await radio.connect()
  const panel = page.getByTestId('mesh-addresses')
  await panel.locator('summary').click()
  await expect(panel).toContainText('Получен отзыв адреса')
  await expect(page.getByText('Через mesh-сеть', { exact: true })).toHaveCount(0)
  await page.evaluate(() => window.dispatchEvent(new Event('offline')))
  const input = page.getByPlaceholder('Введите сообщение...')
  await input.fill('private')
  await input.press('Enter')
  await expect(input).toHaveValue('private')
  expect(peer.received()).toEqual([])
  expect(matrix.sent).toEqual([])
})

test('encrypted Matrix sync keeps a rotated Meshtastic key across replay and offline restart', async ({
  page,
}) => {
  test.setTimeout(90000)
  const node = 0x12345678
  const ts = Math.floor(Date.now() / 1000) - 60
  const first = signMeshtasticBinding(contact, node, 'ab'.repeat(32), ts)
  const next = signMeshtasticBinding(contact, node, 'cd'.repeat(32), ts + 1)
  const matrix = new MeshMatrix(first)
  matrix.updates.push(next, first)
  const current = () =>
    page.evaluate(async (address) => {
      const path = '/src/mesh/store/mesh-routes-store.ts'
      const routes = (await import(path)).useMeshRoutesStore()
      return routes.routeFor(address, 'meshtastic')?.binding
    }, contact.address)
  await matrix.firstStart(page)
  await expect.poll(current, { timeout: 15000 }).toEqual(next)
  matrix.online = false
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#app > *', { state: 'attached' })
  await expect.poll(() => view(page), { timeout: 15000 }).toMatchObject({ sync: 'ERROR' })
  await expect.poll(current).toEqual(next)
  expect(matrix.sent).toEqual([])
})

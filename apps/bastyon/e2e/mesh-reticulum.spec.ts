import { checkPaperQr } from './support/mesh-paper'
import { checkDeliverySchedule } from './support/mesh-resume'
import { checkUntrustedLxmf } from './support/mesh-trust'
import { test, expect } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { DATA, signIn, goTo, installTauriMock, RnsBridge } from './support/mock-mesh'
import { onScreen } from './support/on-screen'
import { signBinding, verifyBinding } from '../src/mesh/binding'
import { deriveRnsIdentity } from '../src/mesh/reticulum/identity'
import { generatePocketnetAddress } from '../src/blockchain/core/addresses/address-generator'
import * as ecc from 'tiny-secp256k1'
import { ECPairFactory } from 'ecpair'
test.describe('reticulum', () => {
  // Свой узел есть в десктопе на macOS и Linux; профиль «Desktop Chrome» —
  // это Windows, где узла нет.
  test.use({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  })

  test('network overview: paths on a graph and in a list', async ({ page }) => {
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
    const now = Date.now() / 1000
    const HUB_ID = 'f0'.repeat(16)
    rns.paths = [
      {
        dest: 'c3'.repeat(16),
        hops: 1,
        via: null,
        interface: 'LAN',
        kind: 'auto',
        updated: now - 60,
        expires: now + 3600,
      },
      {
        dest: 'e5'.repeat(16),
        hops: 3,
        via: HUB_ID,
        interface: 'LAN',
        kind: 'auto',
        updated: now - 120,
        expires: now + 3600,
      },
      {
        dest: '99'.repeat(16),
        hops: 2,
        via: HUB_ID,
        interface: 'LAN',
        kind: 'auto',
        updated: now - 30,
        expires: now + 3600,
      },
    ]
    await installTauriMock(page, rns)
    await goTo(page, '/mesh?net=reticulum')
    await page.getByRole('button', { name: 'Запустить' }).click()
    await expect(page.getByText(RnsBridge.ADDRESS)).toBeVisible()
    rns.emit({
      kind: 'announce',
      aspect: 'lxmf.delivery',
      dest: 'c3'.repeat(16),
      identity: 'd4'.repeat(16),
      name: 'Боб',
      hops: 1,
    })
    rns.emit({
      kind: 'announce',
      aspect: 'nomadnetwork.node',
      dest: 'e5'.repeat(16),
      identity: HUB_ID,
      name: 'Доска района',
      hops: 3,
    })

    const card = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: /^Сеть/ }) })
    await card.getByRole('button', { name: 'Обновить пути' }).click()
    const graph = card.getByRole('img', { name: 'Граф сети Reticulum' })
    // Свой узел, интерфейс, транспортный узел и три адреса.
    await expect(graph.locator('g.node')).toHaveCount(6)
    await expect(graph.locator('g.node.transport text')).toHaveText('Доска района')
    await expect(graph.locator('g.node.delivery text')).toHaveText('Боб')
    // В списке — ближние первыми, с тем, через кого идёт путь.
    const rows = card.getByRole('listitem').filter({ hasText: /·/ })
    await expect(rows.first()).toContainText('Боб')
    await expect(rows.first()).toContainText('собеседник · напрямую · LAN')
    await expect(card.getByText('узел NomadNet · 3 хопа · через Доска района · LAN')).toBeVisible()
    await checkDeliverySchedule(page, rns)
  })

  test('a Bastyon contact over Reticulum in the same chat when the server is down', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    // Боб — собеседник Bastyon; его запись связки подписана его ключами.
    const bobKey = Uint8Array.from({ length: 32 }, (_, i) => i + 40)
    const bobPub = new Uint8Array(ECPairFactory(ecc).fromPrivateKey(bobKey).publicKey)
    const bobAddress = generatePocketnetAddress(Buffer.from(bobPub)).address
    const binding = signBinding({
      address: bobAddress,
      privateKey: bobKey,
      publicKey: bobPub,
      identity: await deriveRnsIdentity(bobKey),
    })
    const ROOM = '!bob:matrix.pocketnet.app'
    const BOB_MX = `@${Buffer.from(bobAddress).toString('hex')}:matrix.pocketnet.app`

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

    // Диалог с Бобом — как из списка с прошлого запуска (сервер чатов в тесте
    // недоступен), маршрут — как из его сообщения «Мой адрес Reticulum».
    await page.evaluate(
      ({ binding, room, partner }) => {
        type Stores = { _s: Map<string, Record<string, (...a: unknown[]) => unknown>> }
        const app = (
          document.querySelector('#app') as unknown as {
            __vue_app__: { config: { globalProperties: { $pinia: Stores } } }
          }
        ).__vue_app__
        const stores = app.config.globalProperties.$pinia._s
        stores.get('messenger-ui')!.setDialogs!([
          { id: room, partner: { id: partner, name: 'Боб' }, unreadCount: 0, createdAt: 1 },
        ])
        stores.get('mesh-routes')!.learn!(binding, 'matrix', { contact: binding.bastyon })
      },
      { binding, room: ROOM, partner: BOB_MX }
    )
    // Узел узнал ключ Боба — писать можно до его announce.
    await expect.poll(() => rns.learned[binding.dest]).toBe(binding.key)

    await page.evaluate(async (room) => {
      type Messenger = {
        openMessenger: () => Promise<void>
        openChat: (id: string) => Promise<void>
      }
      const app = (
        document.querySelector('#app') as unknown as {
          __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, Messenger> } } } }
        }
      ).__vue_app__
      const messenger = app.config.globalProperties.$pinia._s.get('messenger')!
      await messenger.openMessenger()
      // Без ожидания: история Matrix без сервера не загрузится, а чат виден сразу.
      void messenger.openChat(room)
    }, ROOM)

    // Сервера нет — чат сразу, и сообщение уходит через Reticulum.
    await expect(
      page.getByText('Нет связи с сервером — сообщения уйдут через Reticulum.')
    ).toBeVisible()
    const input = page.getByPlaceholder('Введите сообщение...')
    await input.fill('Интернета нет, пишу через mesh')
    await input.press('Enter')
    await expect
      .poll(() => rns.sent.map((m) => [m.to, m.content]))
      .toEqual([[binding.dest, 'Интернета нет, пишу через mesh']])
    // К первому сообщению — своя запись связки: Боб узнает маршрут и так.
    const custom = rns.sent[0]!.custom!
    expect(custom.kind).toBe('bastyon.binding/1')
    // Запись подлинная: подписана ключами аккаунта (узел в тесте подменён).
    expect(verifyBinding(JSON.parse(custom.data))).toMatchObject({ net: 'lxmf' })
    await expect(page.getByText('Интернета нет, пишу через mesh')).toBeVisible()
    await expect(page.getByTitle('Через Reticulum').first()).toBeVisible()

    await checkUntrustedLxmf(page, rns, binding.dest)
    await expect(page.getByText('Unknown signature', { exact: true })).toBeHidden()

    // Ответ Боба по Reticulum — в том же чате.
    rns.emit({
      kind: 'message',
      id: 'from-bob-mesh',
      from: binding.dest,
      title: '',
      content: 'Получил, отвечаю тоже через mesh',
      timestamp: Math.floor(Date.now() / 1000),
      signed: true,
      method: 'direct',
    })
    const reply = page.getByText('Получил, отвечаю тоже через mesh')
    await expect(reply).toBeVisible()
    await reply.click({ button: 'right' })
    await page.getByText('Удалить у меня', { exact: true }).click()
    await page
      .getByRole('dialog')
      .filter({ hasText: 'Уже начатая передача' })
      .getByRole('button', { name: 'Удалить у меня' })
      .click()
    await expect(reply).toBeHidden()
    expect(rns.sent).toHaveLength(1)
    await expect(
      page.getByText('Нет связи с сервером — сообщения уйдут через Reticulum.')
    ).toBeVisible()
  })

  test('open a paper message by its link', async ({ page }) => {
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

    const link = page.getByPlaceholder('lxm://…')
    await link.fill('lxm://QbtgND2PxKlhqJt8Zm3Od8Ym')
    await link.locator('xpath=ancestor::form').getByRole('button', { name: 'Открыть' }).click()
    await expect.poll(() => rns.ingested).toEqual(['lxm://QbtgND2PxKlhqJt8Zm3Od8Ym'])
    await expect(onScreen(page).getByText('Сообщение открыто — оно в чатах.')).toBeVisible()
    await checkPaperQr(page, rns)
  })

  test('browse a NomadNet node: pages, links, a form, back', async ({ page }) => {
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
    rns.pages['/page/index.mu'] = () =>
      '>Доска объявлений\n`!Привет`! из `Ff00NomadNet`f\n-\n`[Правила`:/page/rules.mu]\nИмя: `<name`Гость>\n`[Отправить`:/page/hello.mu`name|lang=ru]\n`[Карта района`:/file/map.png]\n`[Архив`:/file/secret.zip]'
    rns.pages['/page/rules.mu'] = () => '>>Правила\nБудьте вежливы.'
    rns.pages['/page/hello.mu'] = (data) => `Здравствуйте, ${data.field_name} (${data.var_lang})!`
    await installTauriMock(page, rns)
    await goTo(page, '/mesh?net=reticulum')
    await page.getByRole('button', { name: 'Запустить' }).click()
    await expect(page.getByText(RnsBridge.ADDRESS)).toBeVisible()

    const NODE = 'e5'.repeat(16)
    rns.emit({
      kind: 'announce',
      aspect: 'nomadnetwork.node',
      dest: NODE,
      identity: 'f6'.repeat(16),
      name: 'Доска района',
      hops: 2,
    })
    const nodeRow = page.getByRole('listitem').filter({ hasText: 'Доска района' })
    await nodeRow.getByRole('button', { name: 'Открыть' }).click()
    await expect(page.getByText('Доска объявлений')).toBeVisible()
    await expect(page.getByText('Привет', { exact: true })).toHaveCSS('font-weight', '700')
    await expect(page.getByText('NomadNet', { exact: true })).toHaveCSS('color', 'rgb(255, 0, 0)')
    expect(rns.pageRequests[0]).toEqual({ node: NODE, path: '/page/index.mu', data: {} })

    // Ссылка на файл: узел отдаёт его, дальше — окно «Сохранить как».
    await page.getByRole('button', { name: 'Карта района' }).click()
    await page.getByRole('alert').getByRole('button', { name: 'Скачать' }).click()
    await expect(onScreen(page).getByText('Файл сохранён: map.png')).toBeVisible()
    expect(rns.downloads).toEqual([{ node: NODE, path: '/file/map.png' }])
    // Вместо файла узел ответил страницей — она и показана.
    rns.refused.add('/file/secret.zip')
    await page.getByRole('button', { name: 'Архив' }).click()
    await page.getByRole('alert').getByRole('button', { name: 'Скачать' }).click()
    await expect(onScreen(page).getByText('Нет доступа')).toBeVisible()
    await page.getByRole('main').getByRole('button', { name: 'Назад' }).click()

    await page.getByRole('button', { name: 'Правила' }).click()
    await expect(page.getByText('Будьте вежливы.')).toBeVisible()
    await page.getByRole('main').getByRole('button', { name: 'Назад' }).click()

    const name = page.getByRole('textbox', { name: 'name' })
    await expect(name).toHaveValue('Гость')
    await name.fill('Алиса')
    await page.getByRole('button', { name: 'Отправить' }).click()
    await expect(page.getByText('Здравствуйте, Алиса (ru)!')).toBeVisible()
    expect(rns.pageRequests[rns.pageRequests.length - 1]).toEqual({
      node: NODE,
      path: '/page/hello.mu',
      data: { field_name: 'Алиса', var_lang: 'ru' },
    })

    // Узел не ответил — ошибка вместо страницы.
    delete rns.pages['/page/hello.mu']
    await page.getByRole('button', { name: 'Обновить', exact: true }).click()
    await expect(onScreen(page).getByText('Узел не ответил вовремя.')).toBeVisible()
  })
})

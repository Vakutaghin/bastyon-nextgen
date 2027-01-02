import { chooseOption } from './support/choose-option'
import { checkRadioAutostart } from './support/mesh-resume'
import { checkRadioKeyChange } from './support/mesh-trust'
import { test, expect } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { FakeAir, FakeCompanion } from '../src/mesh/meshcore/testing/fake-companion'
import { PUBLIC_CHANNEL_SECRET } from '../src/mesh/meshcore/constants'
import { MeshCoreSession, type SessionMessage } from '../src/mesh/meshcore/session'
import { MeshtasticSession, type MtIncoming } from '../src/mesh/meshtastic/session'
import { FakeMeshAir, FakeMeshtasticDevice } from '../src/mesh/meshtastic/testing/fake-device'
import { signMeshCoreBinding } from '../src/mesh/binding'
import { generatePocketnetAddress } from '../src/blockchain/core/addresses/address-generator'
import * as ecc from 'tiny-secp256k1'
import { ECPairFactory } from 'ecpair'
import {
  DATA,
  signIn,
  goTo,
  installTauriMock,
  RadioBridge,
  MeshModule,
  meshcorePort,
  meshtasticPort,
} from './support/mock-mesh'

/**
 * Переписка через mesh-радио в интерфейсе: страница «Mesh-сети», подключение
 * радио по USB, узлы и контакты, личный чат с подтверждением доставки и
 * ответом, канал. Для Meshtastic — ещё первичная настройка региона с
 * перезагрузкой радио, ответ и реакция собеседника.
 *
 * Радио поддельные (testing в src/mesh/meshcore и meshtastic) и живут в процессе теста; команды
 * `radio_*` приложения приходят к ним через подменённый `__TAURI_INTERNALS__`.
 * Подмена ставится ПОСЛЕ входа: при ней все запросы приложения пошли бы через
 * плагин http Tauri, а вход идёт через подменную ноду в браузере. Второе
 * радио («Боб») управляется из теста.
 */

test('mesh: connect a radio, chat with a node and write to a channel', async ({ page }) => {
  test.setTimeout(120_000)
  const air = new FakeAir()
  const channels = [{ name: 'Public', secret: PUBLIC_CHANNEL_SECRET }]
  const alice = new FakeCompanion(air, { name: 'Alice', channels })
  const bob = new FakeCompanion(air, { name: 'Bob', channels })
  FakeCompanion.introduce(alice, bob)
  const bobSession = await MeshCoreSession.open(bob.connect(), { pollIntervalMs: 0 })
  const bobInbox: SessionMessage[] = []
  bobSession.on('message', (m) => bobInbox.push(m))

  await useMockNode(page, DATA)
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  // Чистый профиль — первый запуск: «Что нового» перекрывает страницу.
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await signIn(page)
  await installTauriMock(page, new RadioBridge(page, () => meshcorePort(alice)))
  await goTo(page, '/mesh?net=meshcore')

  // Страница: радио не подключено, порт USB в списке.
  await expect(page.getByRole('heading', { name: 'Mesh-сети', level: 1 })).toBeVisible()
  await expect(page.getByText('Не подключено')).toBeVisible()
  const portRow = page.getByRole('listitem').filter({ hasText: 'CP2102 USB to UART' })
  await portRow.getByRole('button', { name: 'Подключить' }).click()

  // Подключено: узел, контакт Боб, канал Public.
  await expect(page.getByText('Подключено · Silicon Labs CP2102 USB to UART')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Alice' })).toBeVisible()
  await checkRadioAutostart(page)
  const bobRow = page.getByRole('listitem').filter({ hasText: 'Bob' })
  await expect(bobRow).toContainText('собеседник')
  await expect(page.getByRole('listitem').filter({ hasText: 'Public' })).toContainText(
    'открытый — читают все'
  )

  // Личный чат: сообщение уходит по радио, радио Боба подтверждает.
  await bobRow.getByRole('button', { name: 'Написать' }).click()
  await expect(page.getByText('шифрование на радио, не в приложении')).toBeVisible()
  const input = page.getByPlaceholder('Сообщение по радио')
  await input.fill('Привет из Bastyon')
  await expect(page.getByText('25 / 160 байт')).toBeVisible()
  await input.press('Enter')
  await expect(page.getByText('Привет из Bastyon')).toBeVisible()
  await expect(page.getByTitle('Радио собеседника подтвердило получение')).toBeVisible()
  await expect.poll(() => bobInbox.map((m) => m.text)).toEqual(['Привет из Bastyon'])
  expect(bobInbox[0]).toMatchObject({ kind: 'direct', senderName: 'Alice' })

  // Ответ Боба приходит в открытый чат.
  await bobSession.sendDirect(
    alice.publicKey,
    'Привет, это Боб',
    Math.floor(Date.now() / 1000),
    () => {}
  )
  await expect(page.getByText('Привет, это Боб')).toBeVisible()

  // Канал Public: предупреждение об открытости и отправка.
  await goTo(page, '/mesh')
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Public' })
    .getByRole('button', { name: 'Открыть' })
    .click()
  await expect(page.getByText('открытый канал — читают все').first()).toBeVisible()
  await page.getByPlaceholder('Сообщение по радио').fill('Всем привет')
  await page.getByPlaceholder('Сообщение по радио').press('Enter')
  await expect
    .poll(() => bobInbox.filter((m) => m.kind === 'channel').map((m) => m.text))
    .toEqual(['Всем привет'])
  expect(bobInbox.find((m) => m.kind === 'channel')).toMatchObject({ senderName: 'Alice' })

  await bobSession.close()
})

test('desktop: the mesh page offers the module first, then the radio', async ({ page }) => {
  const alice = new FakeCompanion(new FakeAir(), { name: 'Alice', channels: [] })
  await useMockNode(page, DATA)
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await signIn(page)
  const meshModule = new MeshModule(false)
  await installTauriMock(page, new RadioBridge(page, () => meshcorePort(alice)), meshModule)
  await goTo(page, '/mesh?net=meshcore')

  // Модуля нет: только предложение скачать, вкладок сетей нет.
  await expect(page.getByText('Модуль mesh-сетей')).toBeVisible()
  await expect(page.getByText('Не установлен')).toBeVisible()
  await expect(page.getByRole('tablist', { name: 'Сеть' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Скачать модуль (2.2 МБ)' }).click()

  // Скачан: карточка ушла, радио в списке портов.
  await expect.poll(() => meshModule.installs).toBe(1)
  await expect(page.getByText('Модуль mesh-сетей')).toHaveCount(0)
  await expect(page.getByRole('tablist', { name: 'Сеть' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'CP2102 USB to UART' })).toBeVisible()
})

test('a Bastyon contact over a MeshCore radio when the server is down', async ({ page }) => {
  test.setTimeout(120_000)
  const air = new FakeAir()
  const alice = new FakeCompanion(air, { name: 'Alice' })
  const bob = new FakeCompanion(air, { name: 'Bob' })
  // Радио Боба знает Алису (иначе не расшифрует её ЛС), а радио Алисы Боба —
  // нет: контакт даст маршрут.
  FakeCompanion.introduce(alice, bob)
  alice.contacts = alice.contacts.filter((c) => c.publicKey !== bob.publicKey)
  const bobSession = await MeshCoreSession.open(bob.connect(), { pollIntervalMs: 0 })
  const bobInbox: SessionMessage[] = []
  bobSession.on('message', (m) => bobInbox.push(m))

  // Боб — собеседник Bastyon; адрес его радио подписан его аккаунтом и самим радио.
  const bobKey = Uint8Array.from({ length: 32 }, (_, i) => i + 40)
  const bobPub = new Uint8Array(ECPairFactory(ecc).fromPrivateKey(bobKey).publicKey)
  const bobAddress = generatePocketnetAddress(Buffer.from(bobPub)).address
  const binding = await signMeshCoreBinding(
    { address: bobAddress, privateKey: bobKey, publicKey: bobPub },
    bob.publicKey,
    (text) => bobSession.sign(text)
  )
  expect(binding.rsig).toBeDefined()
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
  await installTauriMock(page, new RadioBridge(page, () => meshcorePort(alice)))
  await goTo(page, '/mesh?net=meshcore')
  await page
    .getByRole('listitem')
    .filter({ hasText: 'CP2102 USB to UART' })
    .getByRole('button', { name: 'Подключить' })
    .click()
  await expect(page.getByRole('heading', { name: 'Alice' })).toBeVisible()

  // Диалог с Бобом — как из списка с прошлого запуска (сервер чатов в тесте
  // недоступен), маршрут — как из его сообщения «Мои адреса в mesh-сетях».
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
      stores.get('mesh-routes')!.learn!(binding, 'matrix', {
        contact: binding.bastyon,
        name: 'Боб',
      })
    },
    { binding, room: ROOM, partner: BOB_MX }
  )
  // Радио Алисы получило контакт Боба.
  await expect.poll(() => alice.contacts.map((c) => c.publicKey)).toContain(bob.publicKey)

  await page.evaluate(async (room) => {
    type Messenger = { openMessenger: () => Promise<void>; openChat: (id: string) => Promise<void> }
    const app = (
      document.querySelector('#app') as unknown as {
        __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, Messenger> } } } }
      }
    ).__vue_app__
    const messenger = app.config.globalProperties.$pinia._s.get('messenger')!
    await messenger.openMessenger()
    void messenger.openChat(room)
  }, ROOM)

  await expect(
    page.getByText('Нет связи с сервером — сообщения уйдут через MeshCore.')
  ).toBeVisible()
  const input = page.getByPlaceholder('Введите сообщение...')
  await input.fill('Сервера нет, пишу по радио')
  await input.press('Enter')
  await expect.poll(() => bobInbox.map((m) => m.text)).toEqual(['Сервера нет, пишу по радио'])
  await expect(page.getByTitle('Через MeshCore').first()).toBeVisible()

  // Ответ Боба по радио — в том же чате.
  await bobSession.sendDirect(
    alice.publicKey,
    'Слышу, отвечаю по радио',
    Math.floor(Date.now() / 1000),
    () => {}
  )
  await expect(page.getByText('Слышу, отвечаю по радио')).toBeVisible()
  await bobSession.close()
})

test('meshtastic: set up a new radio, chat with a node, get a reply and a reaction', async ({
  page,
}) => {
  test.setTimeout(150_000)
  const air = new FakeMeshAir()
  // Новое радио Алисы: регион не выбран — оно молчит, пока его не зададут.
  const alice = new FakeMeshtasticDevice(air, { longName: 'Alice', region: 0 })
  const bob = new FakeMeshtasticDevice(air, { longName: 'Bob' })
  alice.learn(bob)
  bob.learn(alice)
  const bobSession = MeshtasticSession.create(bob.connect('bob'), { textSpacingMs: 0 })
  const bobInbox: MtIncoming[] = []
  bobSession.on('message', (m) => bobInbox.push(m))
  await bobSession.start()

  await useMockNode(page, DATA)
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await signIn(page)
  await installTauriMock(page, new RadioBridge(page, () => meshtasticPort(alice)))
  await goTo(page, '/mesh')

  // Вкладка Meshtastic открыта по умолчанию.
  await expect(page.getByRole('tab', { name: 'Meshtastic' })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  const portRow = page.getByRole('listitem').filter({ hasText: 'CP2102 USB to UART' })
  await portRow.getByRole('button', { name: 'Подключить' }).click()

  // Регион не выбран: предупреждение, выбор региона, перезагрузка и снова на связи.
  await expect(page.getByRole('heading', { name: 'Alice' })).toBeVisible()
  await expect(page.getByText('Регион не выбран — радио ничего не передаёт')).toBeVisible()
  await chooseOption(page.getByRole('combobox', { name: 'Регион' }), { label: 'Россия (868 МГц)' })
  await page.getByRole('button', { name: 'Применить' }).click()
  await expect(page.getByText('Регион не выбран — радио ничего не передаёт')).toBeHidden({
    timeout: 20_000,
  })
  await expect(page.getByText(/^Подключено · /)).toBeVisible({ timeout: 20_000 })
  expect(alice.reboots).toBe(1)
  expect(alice.lora.region).toBe(9)

  // Узел Боб и основной канал.
  const bobRow = page.getByRole('listitem').filter({ hasText: 'Bob' })
  await expect(bobRow).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'LongFast' })).toContainText(
    'открытый — ключ известен всем'
  )

  // Личный чат: шифрование ключами узлов, подтверждение от радио Боба.
  await bobRow.getByRole('button', { name: 'Написать' }).click()
  await expect(page.getByText('шифрование ключами узлов на радио, не в приложении')).toBeVisible()
  const input = page.getByPlaceholder('Сообщение по радио')
  await input.fill('Привет по Meshtastic')
  await expect(page.getByText('28 / 200 байт')).toBeVisible()
  await input.press('Enter')
  await expect(page.getByTitle('Радио собеседника подтвердило получение')).toBeVisible()
  await expect.poll(() => bobInbox.map((m) => m.text)).toEqual(['Привет по Meshtastic'])
  expect(bobInbox[0]).toMatchObject({ kind: 'direct', pki: true })

  // Боб отвечает на сообщение и ставит реакцию — всё по радио.
  const question = bobInbox[0]!.packetId
  await bobSession.sendText({ kind: 'direct', num: alice.nodeNum }, 'Слышу тебя', () => {}, {
    replyId: question,
  })
  await bobSession.sendText({ kind: 'direct', num: alice.nodeNum }, '👍', () => {}, {
    replyId: question,
    emoji: true,
  })
  await expect(page.getByText('Слышу тебя')).toBeVisible()
  await expect(page.getByText('👍')).toBeVisible()

  await checkRadioKeyChange(page, input)
  expect(bobInbox).toHaveLength(1)

  // Канал LongFast: ретрансляцию видно отметкой.
  await goTo(page, '/mesh')
  await page
    .getByRole('listitem')
    .filter({ hasText: 'LongFast' })
    .getByRole('button', { name: 'Открыть' })
    .click()
  await expect(page.getByText('открытый канал — читают все').first()).toBeVisible()
  await page.getByPlaceholder('Сообщение по радио').fill('Всем привет')
  await page.getByPlaceholder('Сообщение по радио').press('Enter')
  await expect
    .poll(() => bobInbox.filter((m) => m.kind === 'channel').map((m) => m.text))
    .toEqual(['Всем привет'])
  await expect(page.getByTitle('Сообщение услышали и передали дальше')).toBeVisible()

  await bobSession.close()
})

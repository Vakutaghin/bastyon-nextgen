import { test, expect, type Page } from '@playwright/test'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { recover } from '@nextgen/pocketnet/account/keys'
import { createMockNetwork, demoNetworkData, demoTxid, SELLERS } from '@nextgen/barteron/fixtures'
import { prepareDesign, signInTestUser, goTo } from './support/designs'
import { useMockNode } from './support/mock-node'

const domain = 'matrix.pocketnet.app'
const room = '!purchase:' + domain
const group = '!group:' + domain
const offerPath = '/barter/' + demoTxid('tablet-ilya')
const builds = process.env.BARTERON_BUILDS
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization,Content-Type,X-Requested-With',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
}
const secrets = ['abandon '.repeat(11) + 'about', '34'.repeat(32)]
async function profile(secret: string, index: number) {
  const account = await recover(secret)
  const profile = {
    id: index + 1,
    name: index ? 'MarketSeller' : 'MarketBuyer',
    address: account.address,
    k: account.messengerKeys().join(','),
  }
  account.destroy()
  return profile
}

test.use({ trace: 'off', serviceWorkers: 'block' })
for (const mode of ['tauri', 'capacitor', 'Classic', 'Orbit'] as const) {
  for (const trio of [false, true])
    test(
      mode +
        (trio
          ? ' - обмен втроем, приглашение и история'
          : ' - покупка, приглашение и ответ в личной комнате'),
      async ({ page, browser }) => {
        test.skip(!builds || process.env.VITE_BARTERON_MODE !== 'embedded')
        test.setTimeout(100000)
        const standalone = mode === 'tauri' || mode === 'capacitor'
        const delivery = mode === 'Orbit' || mode === 'capacitor'
        const path = trio
          ? '/barter/search?source=' +
            demoTxid('laptop-mine') +
            '&target=' +
            demoTxid('road-bike') +
            '&via=' +
            demoTxid('tablet-ilya')
          : offerPath
        const profiles = await Promise.all(
          (trio ? [...secrets, '56'.repeat(32)] : secrets).map(profile)
        )
        const [buyer, seller, third] = profiles.map(
          (p) => '@' + Buffer.from(p.address).toString('hex') + ':' + domain
        ) as [string, string, string]
        const hash = createHash('sha224')
          .update(String(parseInt(buyer.slice(1), 16) * parseInt(seller.slice(1), 16) * 2))
          .digest('hex')
        const rows = JSON.parse(
          JSON.stringify(demoNetworkData(profiles[0]!.address))
            .replaceAll(SELLERS.maria, profiles[2]?.address ?? SELLERS.maria)
            .replaceAll(SELLERS.ilya, profiles[1]!.address)
        )
        rows.offers = rows.offers.filter((o: { hash: string }) =>
          ['laptop-mine', 'tablet-ilya', 'road-bike'].map(demoTxid).includes(o.hash)
        )
        const network = createMockNetwork(rows)
        const data = { profiles, posts: [], comments: [] }
        const messages: {
          event_id: string
          type: string
          sender: string
          origin_server_ts: number
          content: unknown
        }[] = []
        let creation: Record<string, unknown> = {}
        const keys: Record<string, unknown>[] = []
        const joinedPeers = new Set<string>()
        let created = false,
          accepted = false
        async function attach(p: Page, who: string) {
          let last = ''
          await p.route(/\/rpc(?:-ex)?\/(getbarteron\w+|getuserprofile)(?:\?|$)/, async (route) => {
            const req = route.request()
            if (req.method() !== 'POST') return route.fulfill({ headers })
            const { method, parameters } = req.postDataJSON()
            const value =
              method === 'getuserprofile' ? profiles : await network.rpc[method]?.(parameters)
            return route.fulfill({ headers, json: { result: 'success', data: value ?? [] } })
          })
          await p.route('**/_matrix/**', async (route) => {
            const req = route.request(),
              url = new URL(req.url()),
              path = decodeURIComponent(url.pathname)
            const reply = (json: unknown) => route.fulfill({ headers, json })
            if (req.method() === 'OPTIONS') return reply({})
            if (path.endsWith('/login')) {
              expect('@' + req.postDataJSON().user + ':' + domain).toBe(who)
              return reply({ user_id: who, access_token: 'fixture', device_id: 'LOCAL' })
            }
            if (path.endsWith('/versions')) return reply({ versions: ['v1.6'] })
            if (path.endsWith('/filter')) return reply({ filter_id: 'test' })
            if (path.endsWith('/pushrules/')) return reply({ global: {} })
            if (path.endsWith('/createRoom')) {
              expect(created).toBe(false)
              if (trio) {
                const body = req.postDataJSON()
                expect(body.is_direct).toBe(false)
                expect(body.invite.sort()).toEqual([seller, third].sort())
                creation = body.creation_content
              } else
                expect(req.postDataJSON()).toMatchObject({
                  is_direct: true,
                  invite: [seller],
                  room_alias_name: hash,
                })
              created = true
              return reply({ room_id: room })
            }
            if (path.includes('/join/')) {
              expect(trio ? [seller, third] : [seller]).toContain(who)
              joinedPeers.add(who)
              accepted = true
              return reply({ room_id: room })
            }
            if (path.includes('/state/m.room.encryption/')) {
              expect(trio).toBe(true)
              const event_id = '$key' + keys.length
              keys.push({
                type: 'm.room.encryption',
                sender: who,
                state_key: path.split('/').pop(),
                origin_server_ts: Date.now(),
                event_id,
                content: req.postDataJSON(),
              })
              return reply({ event_id })
            }
            if (path.includes('/send/m.room.message/')) {
              expect(path).toContain(room)
              const content = req.postDataJSON()
              expect(content).toMatchObject({
                msgtype: 'm.encrypted',
                ...(trio ? { hash: expect.any(String) } : { version: 2 }),
                block: 10,
              })
              expect(JSON.stringify(content)).not.toMatch(
                /Самовывоз|Почтой|bastyon.com|Договорились/
              )
              const event_id = '$msg' + messages.length
              messages.push({
                event_id,
                content,
                sender: who,
                origin_server_ts: Date.now(),
                type: 'm.room.message',
              })
              return reply({ event_id })
            }
            if (path.endsWith('/sync')) {
              await new Promise((resolve) => setTimeout(resolve, 300))
              const next_batch = [
                created,
                accepted,
                messages.length,
                keys.length,
                joinedPeers.size,
              ].join('-')
              if (last === next_batch) return reply({ next_batch, rooms: {} })
              const initial = !last
              last = next_batch
              const members = (trio ? [buyer, seller, third] : [buyer, seller]).map((id, i) => ({
                type: 'm.room.member',
                state_key: id,
                sender: i && !joinedPeers.has(id) ? buyer : id,
                event_id: '$member' + i + accepted,
                origin_server_ts: Date.now() - 100,
                content: {
                  membership: i && !joinedPeers.has(id) ? 'invite' : 'join',
                  is_direct: !trio,
                },
              }))
              const events = [
                ...members,
                ...(trio
                  ? [
                      {
                        type: 'm.room.create',
                        sender: buyer,
                        event_id: '$create',
                        state_key: '',
                        content: creation,
                        origin_server_ts: Date.now() - 210,
                      },
                      {
                        type: 'm.room.join_rules',
                        sender: buyer,
                        event_id: '$join',
                        state_key: '',
                        content: { join_rule: 'invite' },
                        origin_server_ts: Date.now() - 205,
                      },
                      ...keys,
                    ]
                  : []),
                {
                  type: 'm.room.name',
                  sender: buyer,
                  state_key: '',
                  event_id: '$name',
                  origin_server_ts: Date.now() - 150,
                  content: { name: trio ? 'Barteron' : '#' + hash },
                },
              ]
              const joined: Record<string, unknown> = {}
              if (initial)
                joined[group] = {
                  state: {
                    events: [
                      ...members,
                      { ...members[0], state_key: '@other:' + domain, event_id: '$other' },
                    ],
                  },
                  timeline: { events: [] },
                }
              const invite: Record<string, unknown> = {}
              if (created && who !== buyer && !joinedPeers.has(who))
                invite[room] = { invite_state: { events } }
              else if (created)
                joined[room] = {
                  state: { events },
                  timeline: { events: messages, limited: false },
                  ephemeral: { events: [] },
                  account_data: { events: [] },
                }
              return reply({ next_batch, rooms: { join: joined, invite } })
            }
            if (path.endsWith('/messages')) return reply({ chunk: [] })
            return reply({})
          })
        }
        async function native(p: Page, i: number, build: string) {
          await useMockNode(p, data)
          await attach(p, [buyer, seller, third][i]!)
          const origin = 'http://localhost:5180'
          await p.route(origin + '/**', (route) =>
            route.fulfill({
              path: join(
                builds!,
                build,
                route.request().isNavigationRequest()
                  ? 'index.html'
                  : new URL(route.request().url()).pathname
              ),
            })
          )
          // Simulate the API gaps of the oldest supported WebViews before app startup.
          await p.addInitScript(() => {
            Reflect.deleteProperty(Promise, 'withResolvers')
            Reflect.deleteProperty(Object, 'hasOwn')
            Reflect.deleteProperty(Array.prototype, 'at')
            Reflect.deleteProperty(Crypto.prototype, 'randomUUID')
          })
          await p.goto(origin + (i === 0 ? path : '/'))
          await p.getByRole('button', { name: 'Войти', exact: true }).first().click()
          await p.getByTestId('auth-key').fill(secrets[i] ?? '56'.repeat(32))
          await p.getByTestId('auth-submit').click()
          await expect(p.getByTestId('header-account')).toBeVisible()
        }
        if (standalone) await native(page, 0, mode)
        else {
          const shell = await prepareDesign(page, mode, data)
          await attach(page, buyer)
          await shell.visit('/miniapps')
          await expect(
            page.getByRole('button', { name: /Barteron NextGen.*Встроено.*Открыть/ })
          ).toBeVisible({ timeout: 30000 })
          await signInTestUser(page, profiles[0]!)
          await goTo(page, '/app/barteron.pocketnet.app/transfer')
          const grant = page.getByRole('button', { name: 'Разрешить доступ к аккаунту' })
          await expect(grant.or(page.getByTestId('transfer-prepare'))).toBeVisible({
            timeout: 20000,
          })
          if (await grant.isVisible()) {
            await grant.click()
            await page.getByRole('button', { name: 'Разрешить', exact: true }).last().click()
          }
          await expect(page.getByTestId('transfer-prepare')).toBeVisible()
          await goTo(page, '/app/barteron.pocketnet.app' + path)
        }
        const root = page.locator(standalone ? '#app' : '[data-barteron]')
        const allow = page.getByRole('button', { name: 'Разрешить', exact: true }).last()

        if (trio) {
          await root.getByTestId('chain-propose').click({ timeout: 22000 })
          await page.getByTestId('propose-confirm').click()
        } else {
          await root
            .locator('#item-delivery')
            .getByText(delivery ? 'Почтой, курьером' : 'Самовывоз', { exact: true })
            .click({ timeout: 22000 })
          await root.getByTestId('item-buy').click()
          await page.getByTestId('buy-next').click({ timeout: 8000 })
          await page.getByTestId('buy-open-chat').click({ timeout: 8000 })
        }
        if (!standalone) {
          await expect(allow).toBeVisible({ timeout: 10000 })
          expect(messages).toHaveLength(0)
          expect(created).toBe(false)
          await allow.click()
        }
        await expect.poll(() => messages.length, { timeout: 30000 }).toBe(1)
        const sellerPage = await browser.newPage({ locale: 'ru-RU', serviceWorkers: 'block' })
        try {
          await native(sellerPage, 1, 'capacitor')
          await sellerPage.setViewportSize({ width: 390, height: 844 })
          await sellerPage
            .getByRole('button', { name: 'Чаты', exact: true })
            .click({ timeout: 8000 })
          const dialog = sellerPage.getByTestId('direct-inbox')
          await dialog.getByRole('button', { name: /Принять/ }).click({ timeout: 16000 })
          await expect(dialog).toContainText(
            trio
              ? 'Обмен по цепочке'
              : delivery
                ? 'Почтой, транспортной компанией, курьером'
                : 'Самовывоз',
            { timeout: 18000 }
          )
          expect(
            await sellerPage.evaluate(() =>
              [Promise, Object, Array.prototype, crypto].every(
                (obj, i) =>
                  typeof Reflect.get(obj, ['withResolvers', 'hasOwn', 'at', 'randomUUID'][i]!) ===
                  'function'
              )
            )
          ).toBe(true)
          expect(
            await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)
          ).toBeLessThanOrEqual(1)
          await expect(
            dialog.getByText(trio ? 'Обмен по цепочке' : 'Открыть объявление')
          ).toHaveCount(1)
          await dialog.getByRole('textbox').fill('Договорились')
          await dialog.getByRole('button', { name: 'Отправить' }).click()
          await expect.poll(() => messages.length).toBe(2)
          if (trio) {
            const lastPage = await browser.newPage({ locale: 'ru-RU', serviceWorkers: 'block' })
            try {
              await native(lastPage, 2, 'tauri')
              await lastPage.setViewportSize({ width: 390, height: 844 })
              await lastPage
                .getByRole('button', { name: 'Чаты', exact: true })
                .click({ timeout: 8000 })
              const history = lastPage.getByTestId('direct-inbox')
              await history.getByRole('button', { name: /Принять/ }).click({ timeout: 16000 })
              await expect(history).toContainText('Договорились', { timeout: 16000 })
              await history.getByText('Обмен по цепочке').click()
              await expect(lastPage.getByTestId('chain-page')).toHaveAttribute(
                'data-role',
                'target'
              )
              expect(messages.map((m) => m.sender)).toEqual([buyer, seller])
            } finally {
              await lastPage.close()
            }
            return
          }
          if (standalone) {
            await expect(page.getByTestId('direct-inbox')).toContainText('Договорились', {
              timeout: 12000,
            })
            await page.keyboard.press('Escape')
            await expect(page.getByTestId('direct-inbox')).toHaveCount(0)
            await page.getByRole('button', { name: 'Сообщения в Bastyon' }).click()
            const inbox = page.getByTestId('direct-inbox')
            await inbox.getByRole('button', { name: /MarketSeller/ }).click()
            await expect(inbox).toContainText('Договорились')
            await page.keyboard.press('Escape')
          } else {
            const messenger =
              mode === 'Orbit'
                ? page.getByTestId('orbit-messenger')
                : page.getByRole('region', { name: 'Сообщения', exact: true })
            const reply = messenger.getByText('Договорились', { exact: true }).first()
            await expect(reply).toBeVisible({ timeout: 18000 })
            await messenger.getByRole('button', { name: 'Закрыть', exact: true }).click()
            await expect(reply).not.toBeVisible()
          }
          await expect(root.getByTestId('item-buy')).toBeVisible()
          expect(new URL(page.url()).pathname.endsWith(path)).toBe(true)
          expect(messages.map((m) => m.sender)).toEqual([buyer, seller])
        } finally {
          await sellerPage.close()
        }
      }
    )
}

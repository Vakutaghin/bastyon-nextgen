import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import {
  createMockNetwork,
  demoNetworkData,
  demoTxid,
  GUARANTORS,
  dealPath,
  createDealId,
  dealOpReturn,
} from '@nextgen/barteron/fixtures'
import { goTo, prepareDesign, signInTestUser } from './support/designs'
import { useMockNode } from './support/mock-node'
import { ME } from './support/mock-album'

const prefix = '/app/barteron.pocketnet.app'
const origin = 'http://localhost:5180'
const address = ME.address
const journal = 'BST_MINIAPP_ACTIONS_' + address
const image = 'https://pocketnet.app:8092/i/demo.jpg'
const data = { profiles: [ME], posts: [], comments: [] }
const builds = process.env.BARTERON_BUILDS
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}
const pixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
)

async function intercept(page: Page, native: boolean, payment = false) {
  const network = createMockNetwork({
    ...demoNetworkData('PMockUser1111111111111111111111111'),
    blockMs: 0,
  })
  await page.route('**/api/peertube/**', (route) => route.fulfill({ status: 503, headers }))
  const sent: string[] = []
  const kinds: string[] = []
  let confirmed = false
  let upload = 0
  const terms = {
    offer: demoTxid('tablet-ilya'),
    buyer: address,
    validator: GUARANTORS[0]!,
    fee: '2',
  }
  const deal = { ...terms, id: createDealId(terms, '1234567890abcdef') }
  const opreturn = dealOpReturn(deal.id)
  await page.route(/\/peertube\/(best|roys)/, (route) =>
    route.fulfill({ status: 503, headers, json: { error: 'offline' } })
  )
  await page.route(/^https:\/\/peertube\d+\.pocketnet\.app\//, (route) =>
    route.fulfill({ status: 503, headers })
  )
  await page.route('https://pocketnet.app:8092/**', (route) => {
    const req = route.request()
    if (req.method() === 'POST') {
      upload++
      expect(new URLSearchParams(req.postData()!).get('file')).toMatch(/^\/9j\//)
      return route.fulfill({ headers, json: { data: { ident: 'demo.jpg' } } })
    }
    return route.fulfill({ headers, contentType: 'image/png', body: pixel })
  })
  await page.route(
    /\/rpc(?:-ex)?\/(getbarteron\w+|getuserprofile|getnodeinfo|getfromtotransactions|txunspent|getrawtransaction|sendrawtransactionwithmessage)(?:\?|$)/,
    async (route) => {
      const req = route.request()
      if (req.method() !== 'POST') return route.fulfill({ headers })
      const { method, parameters, signature } = req.postDataJSON()
      const respond = (data: unknown) =>
        route.fulfill({ headers, json: { result: 'success', data } })
      if (method === 'getuserprofile') return native ? respond([ME]) : route.fallback()
      if (method === 'getnodeinfo')
        return payment ? respond({ lastblock: { height: 4000100 } }) : route.fallback()
      if (method === 'getfromtotransactions') {
        expect(parameters.slice(2)).toEqual([3466240, opreturn])
        return respond(
          confirmed && parameters[0] === address && parameters[1] === deal.validator
            ? [
                {
                  hash: sent[0],
                  addrFrom: address,
                  addrTo: deal.validator,
                  opreturn,
                  height: 4000094,
                  amount: 101000000,
                  time: 1700000000,
                },
              ]
            : []
        )
      }
      if (method === 'txunspent')
        return respond([
          {
            txid: 'bb'.repeat(32),
            vout: sent.length,
            amount: payment ? 2 : 0.01,
            confirmations: 8,
            scriptPubKey: '76a91420277d6789a8d638339bdd85a87c07df996d23b788ac',
          },
        ])
      if (method === 'getrawtransaction')
        return respond(
          confirmed && sent.includes(parameters[0]) ? { txid: parameters[0], height: 102 } : null
        )
      if (method === 'sendrawtransactionwithmessage') {
        const [hex, body, type] = parameters
        expect(signature.address).toBe(address)
        kinds.push(type)
        if (payment) {
          expect(type).toBe('transaction')
          expect(hex).toContain(opreturn)
          expect(body.reciever.v).toEqual([{ address: deal.validator, amount: 1.01 }])
          expect(body.message.v).toBe('Safe deal ' + deal.id)
        }
        if (type === 'brtoffer') {
          expect(body.s1).toBe(address)
          expect(body.p.s5).toBe(JSON.stringify([image]))
          if (sent.length) expect(body.s2).toBe(sent[0])
        }
        if (type === 'contentDelete') expect(body.txidEdit).toBe(sent[0])
        const hash = createHash('sha256').update(hex, 'hex').digest()
        sent.push(createHash('sha256').update(hash).digest().reverse().toString('hex'))
        return confirmed ? respond(sent[sent.length - 1]) : route.abort('failed')
      }
      if (network.rpc[method]) return respond(network.rpc[method]!(parameters))
      return route.fallback()
    }
  )
  return {
    sent,
    kinds,
    confirm: () => {
      confirmed = true
    },
    uploads: () => upload,
    deal,
  }
}

test.use({ trace: 'off', serviceWorkers: 'block' })
for (const mode of ['Classic', 'Orbit', 'tauri', 'capacitor'] as const) {
  const native = mode === 'tauri' || mode === 'capacitor'
  for (const payment of [true, false])
    test(
      mode +
        (payment
          ? ' - оплата, отмена и поздний блок'
          : ' - фото, потеря ответа и сверка без повтора'),
      async ({ page }) => {
        test.skip(native ? !builds : process.env.VITE_BARTERON_MODE !== 'embedded')
        test.setTimeout(90000)
        const shell = native ? null : await prepareDesign(page, mode, data)
        if (native) {
          await useMockNode(page, data)
          await page.route(origin + '/**', (route) =>
            route.fulfill({
              path: join(
                builds!,
                mode,
                route.request().isNavigationRequest()
                  ? 'index.html'
                  : new URL(route.request().url()).pathname
              ),
            })
          )
        }
        const node = await intercept(page, native, payment)
        const root = page.locator(native ? '#app' : '[data-barteron]')
        async function open() {
          if (shell) {
            await shell.visit('/miniapps')
            await expect(
              page.getByRole('button', { name: /Barteron NextGen.*Встроено.*Открыть/ })
            ).toBeVisible({ timeout: 30000 })
            await signInTestUser(page)
            await goTo(page, prefix + '/transfer')
            const grant = root.getByRole('button', { name: 'Разрешить доступ к аккаунту' })
            await expect(grant.or(root.getByTestId('transfer-prepare'))).toBeVisible({
              timeout: 30000,
            })
            if (await grant.isVisible()) {
              await grant.click()
              await page
                .getByRole('button', { name: 'Разрешить', exact: true })
                .last()
                .click({ timeout: 9000 })
            }
            await expect(root.getByTestId('transfer-prepare')).toBeVisible()
          } else {
            await page.goto(origin)
            const login = page.getByRole('button', { name: 'Войти', exact: true }).first()
            await expect(login.or(page.getByTestId('header-account'))).toBeVisible()
            if (await login.isVisible()) {
              await login.click()
              await page.getByTestId('auth-key').fill('abandon '.repeat(11) + 'about')
              await page.getByTestId('auth-submit').click()
            }
            await expect(page.getByTestId('header-account')).toBeVisible()
          }
        }
        await open()
        if (payment) {
          const route = (native ? '' : prefix) + '/' + dealPath(node.deal)
          const action = root.getByTestId('deal-action')
          const records = () =>
            page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), journal)
          await goTo(page, route)
          await expect(action).toHaveAttribute('data-mode', 'pay', { timeout: 20000 })
          await root.getByTestId('deal-value').fill('1')
          const ask = async () => {
            await root.getByTestId('deal-confirm').click()
            await root.getByTestId('deal-transfer').click()
            const quote = page.getByTestId('payment-quote')
            await expect(quote).toContainText(node.deal.validator, { timeout: 12000 })
            await expect(quote).toContainText('0,00001 PKOIN')
            await expect(quote).toContainText('1,01001 PKOIN')
          }
          await ask()
          await page.getByTestId('payment-cancel').click()
          await expect(root.getByTestId('deal-failure')).toBeVisible()
          expect(node.sent).toHaveLength(0)
          expect(await records()).toEqual([])
          await ask()
          await page.getByTestId('payment-confirm').click()
          await expect.poll(records, { timeout: 20000 }).toMatchObject([{ stage: 'unknown' }])
          await expect(action).toContainText('Проверяем отправку')
          await expect(root.getByTestId('deal-sent')).toHaveCount(0)
          await open()
          await goTo(page, route)
          await expect(action).toContainText('Проверяем отправку', { timeout: 15000 })
          await expect(root.getByTestId('deal-transfer')).toHaveCount(0)
          node.confirm()
          await root.getByTestId('deal-refresh-inline').click()
          await expect(action).toHaveAttribute('data-mode', 'wait', { timeout: 10000 })
          expect(node.sent).toHaveLength(1)
          return
        }
        await page.evaluate(
          (owner) =>
            localStorage.setItem(
              'barteron:v1:mainnet:' + owner + ':offer_draft',
              JSON.stringify({
                v: 1,
                hash: null,
                baseTxHash: null,
                caption: 'Планшет с чехлом',
                description: 'Тестовое объявление',
                tag: 58069,
                condition: 'new',
                photos: [],
                video: '',
                exchange: 'own',
                tags: [17],
                price: '120',
                currency: 'PKOIN',
                fixCurrency: false,
                geohash: 'ucfv0n1h4s3k',
                selfPickup: { on: true, info: '' },
                directDelivery: { on: false, info: '' },
                pickupPoints: { on: false, ids: [] },
                updatedAt: Date.now(),
              })
            ),
          address
        )
        await goTo(page, (native ? '' : prefix) + '/barter/create')
        const next = root.getByTestId('create-next')
        await next.click({ timeout: 20000 })
        await root
          .getByTestId('create-photo-input')
          .setInputFiles({ name: 'demo.png', mimeType: 'image/png', buffer: pixel })
        await expect(root.getByTestId('create-photo-ready')).toHaveCount(1, { timeout: 12000 })
        const video = root.getByTestId('create-video-add')
        if (native) {
          await expect(video).toHaveCount(0)
          await expect(root).toContainText('Загрузка видео доступна в Bastyon')
        } else {
          await video.click()
          const title = page.getByText('Видео для «Barteron NextGen»')
          await expect(title).toBeVisible({ timeout: 15000 })
          await page.getByRole('button', { name: 'Отмена', exact: true }).last().click()
          await expect(title).toBeHidden()
          await expect(video).toBeEnabled()
          await expect(root.getByTestId('create-photo-ready')).toHaveCount(1)
        }
        for (let i = 0; i < 3; i++) await next.click({ timeout: 6500 })
        await root.getByTestId('create-publish').click({ timeout: 10000 })
        await expect(root.getByTestId('create-panel')).toContainText('Проверяем отправку', {
          timeout: 15000,
        })
        const records = () =>
          page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), journal)
        expect(node.sent).toHaveLength(1)
        expect(node.uploads()).toBe(1)
        expect(await records()).toMatchObject([
          { stage: 'unknown', transaction: node.sent[0], rejected: null },
        ])
        const id = (await records())[0].id
        await goTo(page, (native ? '' : prefix) + '/')
        node.confirm()
        await open()
        await expect
          .poll(records, { timeout: 25000 })
          .toMatchObject([{ id, transaction: node.sent[0], completed: true }])
        expect(node.sent).toHaveLength(1)
        // Exercise the same public methods used by the cabinet, reviews and owner menu
        // against the installed host. Only the fake node above can accept these bytes.
        const result = await page.evaluate(
          async ({ journal, address }) => {
            type Host = ReturnType<
              typeof import('../src/integrations/barteron/host').createMarketHost
            >['host']
            const el = document.querySelector('#app') as unknown as {
              __vue_app__: {
                config: { globalProperties: { $pinia: { _s: Map<string, { sdk: Host }> } } }
              }
            }
            const sdk =
              el.__vue_app__.config.globalProperties.$pinia._s.get('barteron:session')!.sdk
            const [{ transaction: hash, expObject }] = JSON.parse(localStorage.getItem(journal)!)
            const publish = sdk.barteron
            const offer = { ...expObject, hash, caption: 'Планшет с подставкой' }
            await publish.account({
              address,
              tags: [17],
              geohash: 'ucfv0',
              static: false,
              radius: 0,
            })
            await Promise.all([publish.offer(offer), publish.offer(offer)])
            await publish.offer({ ...offer, published: 'withdrawed' })
            await publish.offer({
              ...offer,
              published: 'published',
              caption: 'Обновленный планшет',
            })
            const other = 'ee'.repeat(32)
            await publish.comment({ postid: other, msgparsed: { message: 'Тестовый отзыв' } })
            await publish.vote({ share: other, value: 5, vsaddress: 'PTestSeller' })
            await publish.removeOffer({ hash })
            for (let i = 0; i < 3; i++) await sdk.get.actions()
            return (await sdk.get.actions()).map((r) => r.completed)
          },
          { journal, address }
        )
        expect(node.kinds).toEqual([
          'brtoffer',
          'brtaccount',
          'brtoffer',
          'brtoffer',
          'brtoffer',
          'comment',
          'upvoteShare',
          'contentDelete',
        ])
        expect(result).toEqual(Array(8).fill(true))
        expect(new Set(node.sent).size).toBe(8)
        await shell?.fits()
      }
    )
}

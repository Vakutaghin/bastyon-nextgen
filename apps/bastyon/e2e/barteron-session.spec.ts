import { createHash } from 'node:crypto'
import { join } from 'node:path'
import QRCode from 'qrcode'
import { expect, test, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'

// Serve the actual standalone frontends on an isolated origin, without native plugins.
// All external requests including broadcasts stay under the mock node.
const builds = process.env.BARTERON_BUILDS
const origin = 'http://localhost:5180'
const phrase = 'abandon '.repeat(11) + 'about'
const address = 'PBXC5v3VYuYMCT5nQKNd1VJp2oMqccKtPy'
const login = (page: Page) => page.getByRole('button', { name: 'Войти', exact: true }).first()
const submit = (page: Page) => page.getByTestId('auth-submit').click()
const account = (page: Page) => page.getByTestId('header-account')

async function setup(page: Page, mode: string) {
  const root = join(builds!, mode)
  await useMockNode(page, { profiles: [], posts: [], comments: [] })
  await page.route(origin + '/**', (route) => {
    const url = new URL(route.request().url())
    return route.fulfill({
      path: join(root, route.request().isNavigationRequest() ? 'index.html' : url.pathname),
    })
  })
  await page.addInitScript(() => {
    // The minimum Android WebView lacks this convenience method.
    Reflect.deleteProperty(AbortSignal.prototype, 'throwIfAborted')
    if (!sessionStorage.getItem('initialized')) {
      sessionStorage.setItem('initialized', '1')
      localStorage.setItem('BST_VAULT', 'other-app')
    }
    const open = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (name, version) {
      if (name === 'barteron-auth' && sessionStorage.getItem('busy')) {
        sessionStorage.removeItem('busy')
        throw new DOMException('busy', 'UnknownError')
      }
      return open.call(this, name, version)
    }
  })
}

test.use({ trace: 'off', serviceWorkers: 'block' })
if (builds)
  for (const mode of ['tauri', 'capacitor']) {
    test.describe(mode, () => {
      test('QR, временный вход, восстановление и выход', async ({ page }) => {
        await setup(page, mode)
        await page.goto(origin)
        await login(page).click()
        const dialog = page.getByTestId('desktop-auth')
        const file = dialog.locator('input[type=file]')
        await file.setInputFiles({
          name: 'qr.png',
          mimeType: 'image/png',
          buffer: await QRCode.toBuffer(phrase, { width: 450 }),
        })
        await expect(page.getByTestId('auth-submit')).toBeEnabled()
        await dialog.getByText('Запомнить на этом устройстве').click()
        await submit(page)
        await expect(account(page)).toBeVisible()
        await page.reload()
        await login(page).click()
        await page.getByTestId('auth-key').fill(phrase)
        await submit(page)
        await expect(account(page)).toBeVisible()
        await page.evaluate(() => sessionStorage.setItem('busy', '1'))
        await page.reload()
        await login(page).click()
        await expect(dialog).toContainText('Повторите попытку или удалите сохраненный сеанс')
        await expect(page.getByTestId('auth-key')).toHaveCount(0)
        await submit(page)
        await expect(account(page)).toBeVisible()
        await page.reload()
        await account(page).click()
        await page.getByTestId('profile-menu').getByText('Выйти из аккаунта').click()
        await expect(dialog.locator('code')).toHaveText(address)
        await submit(page)
        await expect(login(page)).toBeVisible()
        await page.reload()
        await expect(login(page)).toBeVisible()
        expect(await page.evaluate(() => localStorage.getItem('BST_VAULT'))).toBe('other-app')
      })

      test('отказ капчи, перезапуск и сверка потерянного ответа без второй отправки', async ({
        page,
      }) => {
        await setup(page, mode)
        let owner = ''
        let script = ''
        let funding = 0
        let sends = 0
        let checks = 0
        let confirmed = false
        let rejected = true
        const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
        await page.route(/^https:\/\/[^/]+\.pocketnet\.app:8899\//, async (route) => {
          const request = route.request()
          if (request.method() !== 'POST') return route.fallback()
          const { pathname, hostname } = new URL(request.url())
          const reply = (data: unknown) =>
            route.fulfill({ headers, json: { result: 'success', data } })
          const body = request.postDataJSON()
          if (pathname === '/info')
            return reply({
              info: {
                wallet: {
                  addresses: { registration: { ready: hostname.startsWith('2.'), unspents: 1 } },
                },
              },
            })
          if (pathname === '/captcha')
            return reply({ id: 'demo', img: '<svg xmlns="http://www.w3.org/2000/svg"/>' })
          if (pathname === '/makecaptcha') {
            if (rejected) {
              rejected = false
              return reply({ id: 'demo', done: false })
            }
            return reply({ id: 'solved', done: true })
          }
          if (pathname === '/free/balance') {
            expect(hostname).toBe('2.pocketnet.app')
            expect(body.captcha).toBe('solved')
            funding++
            owner = body.address
            const hash = createHash('sha256').update(body.signature.pubkey, 'hex').digest()
            script = '76a914' + createHash('ripemd160').update(hash).digest('hex') + '88ac'
            return reply({ action: 'added' })
          }
          if (body.method === 'getuserprofile')
            return reply(confirmed ? [{ address: owner, name: 'TrialMarket' }] : [])
          if (body.method === 'getuseraddress') return reply([])
          if (body.method === 'txunspent')
            return reply([{ txid: 'ab'.repeat(32), vout: 0, amount: 0.001, scriptPubKey: script }])
          if (body.method === 'sendrawtransactionwithmessage') {
            sends++
            expect(body.parameters[2]).toBe('userInfo')
            expect(body.parameters[1].n).toBe('TrialMarket')
            // mock-node refuses broadcasts. Simulate a node that saw the tx before the error.
            return route.fallback()
          }
          if (body.method === 'getrawtransaction') {
            checks++
            confirmed = true
            return reply({ txid: body.parameters[0] })
          }
          return route.fallback()
        })
        await page.goto(origin)
        await login(page).click()
        await page.getByTestId('auth-register').click()
        const name = page.getByTestId('auth-name')
        await name.fill('TrialMarket')
        await submit(page)
        const dialog = page.getByTestId('desktop-auth')
        await expect(dialog.locator('li')).toHaveCount(12)
        await dialog.getByText('Я сохранил фразу в надежном месте').click()
        await submit(page)
        const solve = async () => {
          await dialog.getByRole('textbox', { name: 'Введите символы с картинки' }).fill('demo')
          await submit(page)
        }
        await solve()
        await expect(dialog).toContainText('Проверка не пройдена')
        expect([funding, sends]).toEqual([0, 0])
        await page.reload()
        await expect(name).toHaveValue('TrialMarket')
        await submit(page)
        await solve()
        await expect(name).toBeDisabled()
        expect([funding, sends]).toEqual([1, 1])
        await page.reload()
        await expect(name).toBeDisabled()
        await submit(page)
        await expect(account(page)).toBeVisible()
        await page.reload()
        await expect(account(page)).toBeVisible()
        expect([funding, sends, checks]).toEqual([1, 1, 1])
      })
    })
  }

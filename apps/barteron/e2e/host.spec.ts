import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { createMockNetwork, demoNetworkData, demoTxid } from '@nextgen/barteron/fixtures'
import { readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test, type Page } from '@playwright/test'

/**
 * The app inside a fake Bastyon host, talking through the real legacy sdk.js.
 *
 * The host page lives on another origin and frames the dev server, like
 * Bastyon does. It answers the SDK actions over postMessage with the same
 * message shapes as pocketnet.gui `js/lib/apps/index.js` and bastyon-nextgen
 * `src/mini-apps/core/bridge.ts`: request `{ id, action, data }`, answer
 * `{ response: id, data }` or `{ response: id, error }`.
 */

const APP_URL = 'http://localhost:5180/dev/status'
const HOST_ADDRESS = 'PHostUser22222222222222222222222222'
const SDK_SOURCE = readFileSync(new URL('./fixtures/bastyon-sdk.js', import.meta.url), 'utf8')

interface HostOptions {
  /** Permissions the host reports as granted. */
  granted: string[]
  locale: string
}

function hostPage({ granted, locale }: HostOptions, appUrl = APP_URL): string {
  return `<!doctype html>
<html><body style="margin:0">
<iframe id="app" src="${appUrl}" style="width:100%;height:100vh;border:0"></iframe>
<script>
  const granted = new Set(${JSON.stringify(granted)})
  window.__requests = []
  window.__events = []
  // An event from the host to the app, as js/lib/apps/index.js sends it.
  window.__push = (key, data) =>
    document.getElementById('app').contentWindow.postMessage({ listener: window.__listener, key, data }, '*')
  const answers = {
    appinfo: () => ({
      device: 'fake-host',walletOrigin: location.origin,
      production: false,
      locale: ${JSON.stringify(locale)},
      theme: { rootid: 'dark' },
      margintop: '0px',
      application: { id: 'barteron.pocketnet.app', name: 'Barteron NextGen' },
      project: { url: 'bastyon.com', turl: 'test.pocketnet.app', name: 'Fake Bastyon', protocol: 'bastyon', archivedPeertubeServers: [] },
      alttransport: false,
    }),
    'open.wallet': (data) => {window.walletSection=data.section;return {}},
    rpc: (data) => window.marketRead(data.method, data.parameters),
    checkPermission: (data) => granted.has(data.permission),
    requestPermissions: (data) => { data.permissions.forEach((p) => granted.add(p)) },
    account: () => {
      if (!granted.has('account')) throw new Error('permission')
      return { address: ${JSON.stringify(HOST_ADDRESS)} }
    },
  }
  window.addEventListener('message', async (event) => {
    const message = event.data || {}
    if (message.event) window.__events.push(message)
    // sdk.js subscribes to host events once; the host pushes them to that id.
    if (message.listener && !message.action) {
      window.__listener = message.listener
      event.source.postMessage({ response: message.id, data: {} }, '*')
      return
    }
    if (!message.action) return
    window.__requests.push(message.action)
    const answer = answers[message.action]
    try {
      if (!answer) throw new Error('unknown action ' + message.action)
      event.source.postMessage({ response: message.id, data: await answer(message.data || {}) }, '*')
    } catch (error) {
      event.source.postMessage({ response: message.id, error: String(error.message) }, '*')
    }
  })
</script>
</body></html>`
}

/**
 * The host page is served by a real server on 127.0.0.1: a different origin
 * from the app, but loopback like the bastyon-nextgen dev host. A page that
 * Playwright fulfils itself counts as public, and Chrome's Local Network
 * Access checks then refuse to frame localhost.
 */
let server: Server
let hostOrigin = ''

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const granted = (url.searchParams.get('granted') ?? '').split(',').filter(Boolean)
    const locale = url.searchParams.get('locale') ?? 'ru'
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.end(hostPage({ granted, locale }))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  hostOrigin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

async function openInHost(page: Page, { granted, locale }: HostOptions) {
  await page.route('https://bastyon.com/js/lib/apps/sdk.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: SDK_SOURCE })
  )
  const query = new URLSearchParams({ granted: granted.join(','), locale })
  await page.goto(`${hostOrigin}/?${query}`)
  return page.frameLocator('#app')
}

test.describe('inside a Bastyon host with the real sdk.js', () => {
  test('connects, takes language and theme from the host and reads the address', async ({
    page,
  }) => {
    const app = await openInHost(page, { granted: ['account'], locale: 'sr' })

    await expect(app.getByTestId('status-mode')).toHaveText('Унутар Bastyon-а')
    await expect(app.getByTestId('status-host')).toHaveText('Fake Bastyon')
    await expect(app.getByTestId('status-theme')).toHaveText('dark')
    await expect(app.getByTestId('status-account')).toHaveText(HOST_ADDRESS)
    // «Системная» (the default) follows the host theme.
    await expect(app.locator('html')).toHaveAttribute('data-theme', 'dark')
  })

  test('asks the host for account access when it is not granted', async ({ page }) => {
    const app = await openInHost(page, { granted: [], locale: 'ru' })

    await expect(app.getByTestId('status-account')).toContainText('Нет доступа к аккаунту')
    await app.getByRole('button', { name: 'Разрешить доступ' }).click()
    await expect(app.getByTestId('status-account')).toHaveText(HOST_ADDRESS)
    expect(
      await page.evaluate(() => (window as unknown as { __requests: string[] }).__requests)
    ).toContain('requestPermissions')
  })

  test('adds host wallet navigation to legacy sdk.js', async ({ page }) => {
    const app = await openInHost(page, { granted: ['account'], locale: 'ru' })
    await expect(app.getByTestId('status-account')).toHaveText(HOST_ADDRESS)
    await page.evaluate(
      (address) =>
        (window as unknown as { __push: (key: string, data: unknown) => void }).__push(
          'changestate',
          { route: 'profile/' + address + '#wallet' }
        ),
      HOST_ADDRESS
    )
    await app.getByRole('button', { name: 'История операций' }).click({ timeout: 10000 })
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { walletSection: string }).walletSection)
      )
      .toBe('history')
  })

  test('reports in-app navigation to the host', async ({ page }) => {
    const app = await openInHost(page, { granted: ['account'], locale: 'ru' })
    await app.getByRole('link', { name: '/about' }).click()
    await expect(app.getByTestId('about-page')).toBeVisible()

    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as unknown as { __events: { event: string; data: { value: string } }[] }).__events
            .filter((e) => e.event === 'changestate')
            .map((e) => e.data.value)
        )
      )
      .toContain('about')
  })

  test('follows the previous host to another page (changestate)', async ({ page }) => {
    const app = await openInHost(page, { granted: ['account'], locale: 'ru' })
    await expect(app.getByTestId('status-account')).toHaveText(HOST_ADDRESS)
    // Every page the app goes to from here on.
    const frame = page.frame({ url: /localhost:5180/ })!
    await frame.evaluate(() => {
      const w = window as unknown as { __went: string[] }
      w.__went = []
      const app = (
        document.querySelector('#app') as unknown as {
          __vue_app__: {
            config: {
              globalProperties: {
                $router: { afterEach(fn: (to: { fullPath: string }) => void): void }
              }
            }
          }
        }
      ).__vue_app__
      app.config.globalProperties.$router.afterEach((to) => w.__went.push(to.fullPath))
    })
    // bastyon-nextgen sends its own address on every page change: not followed.
    await page.evaluate(() =>
      (window as unknown as { __push(k: string, d: unknown): void }).__push('changestate', {
        path: '/app/barteron.pocketnet.app/about',
      })
    )
    // A Barteron NextGen link opened in the previous Bastyon while the app is open.
    await page.evaluate(() =>
      (window as unknown as { __push(k: string, d: unknown): void }).__push('changestate', {
        route: 'help#search',
      })
    )
    await expect(app.getByTestId('tips-page')).toContainText('Как искать объявления?')
    // Messages arrive in order: a followed `path` would have gone first.
    expect(await frame.evaluate(() => (window as unknown as { __went: string[] }).__went)).toEqual([
      '/help#search',
    ])
  })
})

// Optional smoke against all three built frontends. All traffic is local to the test.
const builds = process.env.BARTERON_BUILDS
if (builds) {
  for (const mode of ['production', 'tauri', 'capacitor']) {
    test('built marketplace ' + mode + ' opens the shared bike offer', async ({ page }) => {
      const network = createMockNetwork({ ...demoNetworkData(HOST_ADDRESS), blockMs: 0 })
      const root = join(builds, mode)
      const app = 'http://localhost:5180/barter/' + demoTxid('bike')
      const read = (method: string, parameters: unknown[]) =>
        network.rpc[method]?.(parameters) ?? []
      await page.exposeFunction('marketRead', read)
      await page.route('**/*', async (route) => {
        const req = route.request()
        const url = new URL(req.url())
        if (url.origin === hostOrigin)
          return route.fulfill({
            contentType: 'text/html',
            body: hostPage({ locale: 'ru', granted: [] }, app),
          })
        if (url.href === 'https://bastyon.com/js/lib/apps/sdk.js')
          return route.fulfill({ contentType: 'text/javascript', body: SDK_SOURCE })
        if (url.origin === 'http://localhost:5180') {
          if (req.isNavigationRequest()) {
            if (mode === 'production')
              return route.fulfill({
                contentType: 'text/html',
                body: execFileSync('php', [join(root, 'index.php')], {
                  env: { ...process.env, BARTERON_RPC: 'http://127.0.0.1:1/' },
                }),
              })
            return route.fulfill({ path: join(root, 'index.html') })
          }
          return route.fulfill({ path: join(root, url.pathname) })
        }
        if (url.pathname.startsWith('/rpc/')) {
          const headers = {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': 'Content-Type',
          }
          if (req.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 })
          const { method, parameters } = req.postDataJSON()
          return route.fulfill({
            headers,
            json: { result: 'success', data: read(method, parameters) },
          })
        }
        await route.abort()
      })
      await page.goto(mode === 'production' ? hostOrigin : app)
      const view = mode === 'production' ? page.frameLocator('#app') : page
      await expect(view.getByRole('heading', { name: 'Велосипед горный, рама M' })).toBeVisible({
        timeout: 15000,
      })
    })
  }
}

for (const blocked of [false, true]) {
  test('transfer inside original frame, storage blocked = ' + blocked, async ({ page }) => {
    await page.addInitScript(
      ({ owner, blocked }) => {
        if (window.self === window.top) return
        if (blocked) {
          const real = window.localStorage
          Object.defineProperty(window, 'localStorage', {
            get() {
              if (new Error().stack?.includes('/deps/pinia.js')) return real
              throw new DOMException('Storage unavailable', 'SecurityError')
            },
          })
        } else {
          localStorage.setItem(
            owner + '_offer_draft',
            JSON.stringify({ v: 1, caption: 'Тестовая книга', geohash: 'ucfv0', updatedAt: 1 })
          )
          localStorage.setItem(owner + '_autorenew_snooze', String(Date.now()))
        }
      },
      { owner: HOST_ADDRESS, blocked }
    )
    await page.exposeFunction('marketRead', () => [])
    const frame = await openInHost(page, { granted: ['account'], locale: 'ru' })
    await expect(frame.getByTestId('status-account')).toHaveText(HOST_ADDRESS)
    await frame.locator('body').evaluate(() => {
      history.pushState({}, '', '/transfer')
      dispatchEvent(new PopStateEvent('popstate'))
    })
    await frame.getByTestId('transfer-prepare').click({ timeout: 10000 })
    const view = frame.getByTestId('transfer')
    if (blocked) {
      await expect(view).toContainText('Нет доступа к данным')
      await expect(view.getByTestId('transfer-confirm')).toHaveCount(0)
    } else {
      await expect(view).toContainText(HOST_ADDRESS)
      await view.getByTestId('transfer-confirm').click()
      const transfer = await view.locator('textarea').inputValue()
      expect(JSON.parse(transfer).drafts[0].caption).toBe('Тестовая книга')
      expect(transfer).not.toContain('ucfv0')
    }
  })
}

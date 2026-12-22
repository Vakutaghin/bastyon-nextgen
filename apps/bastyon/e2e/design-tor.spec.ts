import { test, expect } from '@playwright/test'
import { designs, prepareDesign } from './support/designs'
import { patchStore } from './support/orbit-store'

for (const design of designs) {
  test(design + ' - Tor, фото после Ready и повторного подключения', async ({ page }) => {
    test.setTimeout(120000)
    const { visit, fits } = await prepareDesign(page, design, {
      profiles: [],
      posts: [],
      comments: [],
    })
    // В веб-сборке нет внутренних адресов Tauri. Воспроизводим разрешение
    // Windows из tauri.conf.json только в документе тестового стенда.
    if (design === 'Classic' || process.env.E2E_ORBIT_CLIENT === '1')
      await page.route('http://localhost:1980/', async (route) => {
        const response = await route.fetch()
        const body = (await response.text()).replace(
          "img-src 'self'",
          "img-src 'self' http://bastyon-tor.localhost"
        )
        await route.fulfill({ response, body })
      })
    let ready = false
    let direct = 0
    let refused = 0
    let delivered = 0
    await page.route('https://media.test/**', (route) => {
      direct++
      return route.abort()
    })
    await page.route('http://bastyon-tor.localhost/**', (route) => {
      if (!ready) {
        refused++
        return route.fulfill({ status: 503, headers: { 'Cache-Control': 'no-store' } })
      }
      delivered++
      return route.fulfill({
        headers: { 'Cross-Origin-Resource-Policy': 'cross-origin' },
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"/>',
      })
    })
    await visit('/', 60000)
    await expect(page.getByRole('heading', { name: 'Лента', exact: true }).first()).toBeVisible({
      timeout: 30000,
    })
    await page.evaluate(async (path) => {
      const policy = await import(path)
      // Установить реальную CSP с подменой только выдачи адреса Windows.
      Object.assign(window, {
        __TAURI_INTERNALS__: {
          convertFileSrc: (url: string) =>
            'http://bastyon-tor.localhost/' + encodeURIComponent(url),
        },
      })
      policy.applyTorMediaPolicy()
    }, '/src/helpers/tor/tor-media-policy.ts')
    for (let pass = 1; pass <= 2; pass++) {
      ready = false
      await patchStore(page, 'tor', { enabled: true, available: true, status: 'bootstrapping' })
      const before = refused
      await page.evaluate((pass) => {
        const panel = document.getElementById('tor-fixture') ?? document.createElement('aside')
        panel.id = 'tor-fixture'
        panel.style.cssText = 'position:fixed;top:0;left:0;width:100px;height:50px'
        document.body.appendChild(panel)
        panel.innerHTML = '<img width="16" height="16"><img width="16" height="16">'
        const [avatar, photo] = panel.querySelectorAll('img')
        for (const img of [avatar!, photo!]) img.onerror = () => img.remove()
        avatar!.src = 'https://media.test/avatar' + pass
        photo!.srcset =
          'https://media.test/photo' + pass + ' 1x, https://media.test/large' + pass + ' 2x'
      }, pass)
      await expect.poll(() => refused - before).toBeGreaterThanOrEqual(2)
      await expect(page.locator('#tor-fixture img')).toHaveCount(2)
      ready = true
      await patchStore(page, 'tor', { status: 'ready' })
      await expect
        .poll(() =>
          page
            .locator('#tor-fixture img')
            .evaluateAll((imgs) => imgs.map((img) => (img as HTMLImageElement).naturalWidth))
        )
        .toEqual([16, 16])
      expect(delivered).toBeGreaterThanOrEqual(2 * pass)
      expect(direct).toBe(0)
    }
    await fits()
  })

  test(design + ' - Tor, ошибка маршрута и ввод мостов на узком экране', async ({ page }) => {
    test.setTimeout(120000)
    const { visit, fits } = await prepareDesign(page, design, {
      profiles: [],
      posts: [],
      comments: [],
    })
    await page.setViewportSize({ width: 360, height: 640 })
    await visit('/', 60000)
    await expect(page.locator('#app')).toContainText('Лента', { timeout: 30000 })
    const button = page.getByRole('button', { name: /^Tor(:|$)/ }).first()
    await expect(button).toHaveCount(0)
    await patchStore(page, 'tor', {
      available: true,
      enabled: true,
      status: 'failed',
      routeProblem: 'window',
    })
    await button.click({ timeout: 10000 })
    await expect(page.getByRole('status').filter({ hasText: 'tor_window' })).toBeVisible()
    await page.evaluate(() => {
      Object.assign(window, { __TAURI__: {} })
    })
    await patchStore(page, 'tor', { routeProblem: null, status: 'bootstrapping', bootstrapPct: 43 })
    await expect(page.getByRole('progressbar', { name: /43%/ })).toBeAttached()
    await page.getByText('Свои мосты', { exact: true }).last().click()
    const field = page.getByRole('textbox', { name: 'Свои мосты' })
    await field.fill('draft')
    await page.setViewportSize({ width: 360, height: 360 })
    await field.press('End')
    await field.press('x')
    await expect(field).toHaveValue('draftx')
    await expect(field).toBeInViewport()
    await fits()
  })
}

for (const design of designs) {
  test(
    design + ' - Tor, перезапуск iframe после подтверждения прокси Android',
    async ({ page }) => {
      test.setTimeout(120000)
      const { visit } = await prepareDesign(page, design, { profiles: [], posts: [], comments: [] })
      let visits = 0
      await page.route('https://docs.pocketnet.app/**', (route) => {
        // Classic также загружает значок сервиса с того же хоста.
        if (!route.request().isNavigationRequest()) return route.abort()
        visits++
        return route.fulfill({
          contentType: 'text/html',
          headers: { 'Cross-Origin-Embedder-Policy': 'credentialless' },
          body: '<main>Demo service</main><script>parent.postMessage({event:"loaded"},"*")</script>',
        })
      })
      await visit('/app/app.pocketnet.docs', 60000)
      const frame = page.locator('iframe')
      const service = page.frameLocator('iframe').getByText('Demo service')
      await expect(service).toBeVisible({ timeout: 30000 })
      await patchStore(page, 'tor', {
        builtin: true,
        available: true,
        enabled: true,
        status: 'bootstrapping',
      })
      await expect(frame).toHaveCount(0)
      expect(visits).toBe(1)
      await patchStore(page, 'tor', { status: 'ready' })
      await expect(service).toBeVisible()
      await expect(frame).toHaveAttribute('allow', /geolocation 'none'/)
      expect(visits).toBe(2)
      await patchStore(page, 'tor', { status: 'failed' })
      await expect(frame).toHaveCount(0)
      await patchStore(page, 'tor', { status: 'ready' })
      await expect(service).toBeVisible()
      expect(visits).toBe(3)
      await patchStore(page, 'tor', { enabled: false, status: 'off' })
      await expect(service).toBeVisible()
      await expect(frame).not.toHaveAttribute('allow', /geolocation 'none'/)
      await expect.poll(() => visits).toBe(4)
    }
  )
}

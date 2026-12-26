// Real secure context + transient activation. The two choosers are doubles.
// All requests are fulfilled in memory. No hardware, Vite server or app profile.
// pnpm --filter bst exec node scripts/test-web-radio.mjs [chrome]
import assert from 'node:assert/strict'
import console from 'node:console'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'vite'

const result = await build({
  configFile: false,
  envFile: false,
  publicDir: false,
  logLevel: 'error',
  build: {
    target: 'esnext',
    write: false,
    lib: {
      entry: fileURLToPath(new URL('../src/mesh/radio/testing/web-radio.ts', import.meta.url)),
      name: 'radio',
      formats: ['iife'],
    },
  },
})
const source = result[0].output[0].code

async function check(radio) {
  const { navigator, document, DOMException } = globalThis
  let requests = 0
  async function cancel() {
    requests++
    throw new DOMException('mock picker', 'NotFoundError')
  }
  Object.defineProperties(navigator, {
    serial: { value: { requestPort: cancel, getPorts: async () => [] } },
    bluetooth: { value: { requestDevice: cancel } },
  })
  const button = document.querySelector('button')
  async function attempt() {
    const results = await Promise.allSettled([
      radio.requestSerial(115200),
      radio.requestBluetooth('6e400001-b5a3-f393-e0a9-e50e24dcca9e'),
    ])
    button.textContent = [...results.map((r) => r.reason.code), requests].join(' ')
  }
  await attempt()
  button.onclick = attempt
}

const browser = await chromium.launch({ channel: process.argv[2] })
try {
  for (const scheme of ['http', 'https']) {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    const url = scheme + '://mesh.test/'
    await page.route('**/*', (route) =>
      route.request().url() === url
        ? route.fulfill({
            contentType: 'text/html',
            body: `<button></button><script>${source}\n;(${check})(radio)</script>`,
          })
        : route.abort()
    )
    await page.goto(url)
    const button = page.locator('button')
    const before = await button.textContent()
    assert.equal(
      before,
      scheme === 'http' ? 'unsupported unsupported 0' : 'activation_required activation_required 0'
    )
    await button.click()
    const after = await button.textContent()
    assert.equal(after, scheme === 'http' ? before : 'cancelled cancelled 2')
    console.log(browser.version(), scheme, before, '->', after)
    await page.close()
  }
} finally {
  await browser.close()
}

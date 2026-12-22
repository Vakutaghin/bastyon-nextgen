import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import { useMockNode, type MockNodeData } from './support/mock-node'

/**
 * Ссылки в посте: в тексте — цветом и с подчёркиванием; карточка ссылки —
 * квадратная картинка слева (открывается в просмотрщике), текст справа, всё
 * мимо картинки — ссылка в новом окне; ширина ограничена, карточка у левого
 * края. Нода подменная.
 */

const ALICE = 'PXXwfNRT7hD6UYeQQMBXSoLsJH4xDdGc4D'
const LINK = 'https://example.org/article'
const OG_IMAGE = 'https://bastyon.com/images/og.png'

const DATA: MockNodeData = {
  profiles: [{ address: ALICE, name: 'alice_ng' }],
  posts: [
    {
      txid: 'a'.repeat(64),
      address: ALICE,
      message: `Почитайте ${LINK} — там подробно.`,
      url: LINK,
      ago: 300,
    },
  ],
  comments: [],
  linkPreviews: {
    [LINK]: {
      title: 'Как устроена сеть Pocketnet',
      description: 'Подробный разбор: ноды, репутация, публикации и комиссии.',
      site_name: 'Example',
      image: OG_IMAGE,
    },
  },
}

const IMAGE = readFileSync(join(process.cwd(), 'public/img/icon-512.png'))

async function open(page: Page, data = DATA): Promise<void> {
  await useMockNode(page, data)
  await page.route(OG_IMAGE, (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: IMAGE })
  )
  // Сайт из ссылки открывается в новом окне — отвечаем за него тут же.
  await page
    .context()
    .route(LINK, (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Example</title>' })
    )
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
}

test('ссылка в тексте поста — цветом и с подчёркиванием', async ({ page }) => {
  test.setTimeout(120_000)
  await open(page)
  const post = page.locator('.post-card').filter({ hasText: 'Почитайте' }).first()
  const link = post.getByRole('link', { name: LINK, exact: true })
  await expect(link).toBeVisible({ timeout: 30_000 })
  const style = await link.evaluate((a) => {
    const text = getComputedStyle(a.parentElement!)
    const own = getComputedStyle(a)
    return { line: own.textDecorationLine, color: own.color, textColor: text.color }
  })
  expect(style.line).toContain('underline')
  expect(style.color).not.toBe(style.textColor)
})

test('карточка ссылки: квадрат слева открывает просмотрщик, остальное — сайт', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1400, height: 900 })
  await open(page)
  const card = page.getByTestId('link-preview-card').first()
  await expect(card).toContainText('Как устроена сеть Pocketnet', { timeout: 30_000 })

  const image = card.locator('img')
  await expect(image).toBeVisible()
  const img = (await image.boundingBox())!
  const title = (await card.getByText('Как устроена сеть Pocketnet').boundingBox())!
  const box = (await card.boundingBox())!
  expect(Math.abs(img.width - img.height)).toBeLessThan(1)
  expect(img.x + img.width).toBeLessThanOrEqual(title.x)
  expect(box.width).toBeLessThanOrEqual(800)
  // Карточка у левого края поста — там же, где его текст.
  const text = (await page.locator('.post-card').first().getByText('Почитайте').boundingBox())!
  expect(Math.abs(box.x - text.x)).toBeLessThan(2)

  await card.getByRole('button', { name: 'Открыть картинку' }).click()
  await expect(page.getByRole('button', { name: 'Скачать изображение' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Скачать изображение' })).toBeHidden()

  // Нажатие мимо картинки — сайт в новом окне.
  const popup = page.waitForEvent('popup')
  await card.click({ position: { x: box.width - 20, y: box.height - 10 } })
  expect((await popup).url()).toContain('example.org/article')
})

test('остальные ссылки запрашиваются только после раскрытия', async ({ page }) => {
  const urls = Array.from({ length: 10 }, (_, index) => LINK + index)
  const requested: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('urlPreview')) {
      requested.push(request.postDataJSON().url)
    }
  })
  await open(page, {
    ...DATA,
    posts: [{ txid: 'b'.repeat(64), address: ALICE, ago: 100, message: urls.join(' ') }],
    linkPreviews: Object.fromEntries(urls.map((url) => [url, { title: url }])),
  })
  const post = page.locator('.post-card').first()
  const cards = post.getByTestId('link-preview-card')
  await expect(cards).toHaveCount(1)
  expect(requested).toEqual([urls[0]])
  await post.getByRole('button', { name: 'Еще ссылки (9)' }).click()
  await expect(cards).toHaveCount(10)
  expect(new Set(requested)).toEqual(new Set(urls))
  await post.getByRole('button', { name: 'Свернуть ссылки' }).click()
  await expect(cards).toHaveCount(1)
  await post.getByRole('button', { name: 'Еще ссылки (9)' }).click()
  await expect(cards).toHaveCount(10)
  expect(requested).toHaveLength(10)
})

test.describe('ссылки на сенсорном экране', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('адрес в тексте можно выделить, а перетаскивание отключено', async ({ page }) => {
    await open(page)
    const link = page.locator('.post-card').getByRole('link', { name: LINK, exact: true }).first()
    await expect(link).toBeVisible()
    const result = await link.evaluate((a) => {
      const style = getComputedStyle(a)
      const selection = window.getSelection()!
      selection.selectAllChildren(a)
      return {
        text: selection.toString(),
        drag: style.getPropertyValue('-webkit-user-drag'),
        select: style.userSelect || style.getPropertyValue('-webkit-user-select'),
      }
    })
    expect(result).toEqual({ text: LINK, drag: 'none', select: 'text' })
  })
  test('Android WebView предлагает скопировать адрес нажатой ссылки целиком', async ({ page }) => {
    await page.addInitScript(() => {
      // Android registers keyboard listeners on startup through the native bridge.
      Object.assign(window, {
        CapacitorCustomPlatform: { name: 'android' },
        Capacitor: {
          PluginHeaders: [
            { name: 'Keyboard', methods: [{ name: 'addListener' }, { name: 'removeListener' }] },
          ],
          nativeCallback: () => 'keyboard-listener',
        },
      })
      Object.defineProperty(navigator.clipboard, 'writeText', {
        value: async (text: string) => {
          document.body.dataset.copied = text
        },
      })
    })
    await open(page)
    const link = page.locator('.post-card').getByRole('link', { name: LINK, exact: true }).first()
    await link.scrollIntoViewIfNeeded()
    await link.dispatchEvent('contextmenu', { pointerType: 'touch' })
    const copy = page.getByRole('menuitem', { name: 'Копировать ссылку', exact: true })
    await expect(copy).toBeVisible()
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(LINK)
    await copy.tap()
    await expect(page.locator('body')).toHaveAttribute('data-copied', LINK)
    await expect(copy).toBeHidden()
  })
})

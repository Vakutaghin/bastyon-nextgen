import { test, expect, type Page } from '@playwright/test'
import { useMockNode, type MockNodeData } from './support/mock-node'
import { onScreen } from './support/on-screen'
import { useMockPeerTube, VIDEO_URL } from './support/mock-peertube'
import { skipWithoutWebKitMedia } from './support/webkit-media'
import { UI } from '../src/components/testing/ui-selectors'

/**
 * Каналы в мессенджере: «Читать в мессенджере» в профиле автора, канал в
 * списке рядом с чатами, лента постов, фильтр «Все» и «Личные / Группы / Каналы»,
 * который помнится и общий у окошка и полноэкранного мессенджера. Сервер
 * чатов не нужен: каналы — посты с ноды (подменной).
 */

const MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const ALICE = 'PXXwfNRT7hD6UYeQQMBXSoLsJH4xDdGc4D'
const BOB = 'PR7srzZt4EfcNb3s27grgmiG8aB9vYNV82'
const HOUR = 3600

const DATA: MockNodeData = {
  profiles: [
    { address: ALICE, name: 'alice_ng' },
    { address: BOB, name: 'bob_ng' },
  ],
  posts: [
    { txid: 'a'.repeat(64), address: ALICE, message: 'Первый пост Алисы', ago: 72 * HOUR },
    {
      txid: 'b'.repeat(64),
      address: ALICE,
      caption: 'Заголовок второго',
      message: 'Текст второго поста',
      ago: 2 * HOUR,
      comments: 3,
    },
    { txid: 'c'.repeat(64), address: ALICE, message: 'Свежий пост Алисы', ago: 600 },
    { txid: 'd'.repeat(64), address: BOB, message: 'Пост Боба', ago: 300 },
  ],
  comments: [],
}

async function signIn(page: Page, data: MockNodeData = DATA): Promise<void> {
  await useMockNode(page, data)
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await page.getByRole('button', { name: 'Войти' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Вход в аккаунт' })
  await dialog.locator('input, textarea').first().fill(MNEMONIC)
  await dialog.getByRole('button', { name: 'Войти' }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
}

/** Действие стора pinia — то, что в приложении делает кнопка, до которой тесту долго идти. */
/** Фишка фильтра над списком чатов. */
function chip(page: Page, name: RegExp) {
  return page.getByRole('group', { name: 'Что показать в списке' }).getByRole('button', { name })
}

async function callStore(page: Page, id: string, action: string, ...args: unknown[]) {
  await page.evaluate(
    async ([storeId, name, params]) => {
      type Store = Record<string, (...a: unknown[]) => unknown>
      const app = (
        document.querySelector('#app') as unknown as {
          __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, Store> } } } }
        }
      ).__vue_app__
      await app.config.globalProperties.$pinia._s.get(storeId as string)![name as string]!(
        ...(params as unknown[])
      )
    },
    [id, action, args] as const
  )
}

/** Вход закрывает окно до завершения resetMessenger. Пока аккаунт не
 * подключен к списку каналов, setChannel пропускает запись. Синк Matrix не нужен. */
async function addChannel(page: Page, address: string): Promise<void> {
  await page.waitForFunction(() => {
    const app = (
      document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: { globalProperties: { $pinia: { _s: Map<string, { owner?: string }> } } }
        }
      }
    ).__vue_app__
    return !!app.config.globalProperties.$pinia._s.get('messenger-channels')?.owner
  })
  await callStore(page, 'messenger-channels', 'setChannel', address, true)
}

async function readAliceInMessenger(page: Page): Promise<void> {
  await page.goto(`/${ALICE}`)
  // Кнопка и в боковой колонке (компьютер), и в шапке профиля (телефон) — видна одна.
  const read = page.getByTestId('profile-channel').filter({ visible: true })
  await expect(read).toHaveText('Читать в мессенджере', { timeout: 30_000 })
  await read.click()
  await expect(onScreen(page).getByText('Публикации alice_ng теперь в мессенджере')).toBeVisible()
  await expect(read).toHaveText('Открыть в мессенджере')
  await expect(page.getByTestId('profile-channel-stop').filter({ visible: true })).toBeVisible()
}

/** Лента канала alice_ng: только её посты, старые сверху, свежий внизу. */
async function checkChannelFeed(page: Page): Promise<void> {
  const title = page.getByTestId('channel-title').last()
  await expect(title).toContainText('alice_ng', { timeout: 30_000 })
  await expect(title).toContainText('Канал')
  const posts = page.getByTestId('channel-post')
  await expect(posts).toHaveCount(3, { timeout: 30_000 })
  await expect(posts.first()).toContainText('Первый пост Алисы')
  await expect(posts.nth(1)).toContainText('Заголовок второго')
  await expect(posts.nth(1)).toContainText('Текст второго поста')
  await expect(posts.last()).toContainText('Свежий пост Алисы')
  await expect(page.getByText('Пост Боба')).toHaveCount(0)
  // Подписи дней: свежий пост — сегодня (сразу после полуночи — вчера).
  await expect(page.getByText(/^(Сегодня|Вчера)$/).first()).toBeVisible()
  // Поля ввода нет; написать автору — значок в шапке рядом с именем.
  await expect(page.getByTestId('channel-write').last()).toHaveAttribute(
    'aria-label',
    'Написать автору'
  )
  // Свежий пост в зоне видимости: лента открылась внизу.
  await expect(posts.last()).toBeInViewport()
}

/** Посты не сжаты: всё содержимое видно, ничего не обрезано. */
async function expectPostsWhole(page: Page): Promise<void> {
  const clipped = await page
    .getByTestId('channel-post')
    .evaluateAll((els) => els.filter((e) => e.scrollHeight > e.clientHeight + 1).length)
  expect(clipped).toBe(0)
}

/** Пост открывается целиком в окне поста, и оно поверх мессенджера. */
async function openPostOnTop(page: Page): Promise<void> {
  await page.getByTestId('channel-post').last().click()
  const modal = page.locator(UI.modalContent).filter({ hasText: 'Свежий пост Алисы' })
  await expect(modal).toBeVisible({ timeout: 15_000 })
  const onTop = await modal.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + 40)
    return !!hit && el.contains(hit)
  })
  expect(onTop).toBe(true)
  await page.keyboard.press('Escape')
  await expect(modal).toBeHidden()
}

test('профиль → «Читать в мессенджере» → канал в списке, лента, фильтр помнится', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await signIn(page)
  await readAliceInMessenger(page)

  await page.getByTestId('profile-channel').filter({ visible: true }).click()
  await checkChannelFeed(page)
  await openPostOnTop(page)

  // Назад к списку: канал отличим от чатов — мегафон, «Канал», последний пост.
  await page.keyboard.press('Escape')
  const row = page.locator('[data-testid=chat-row][data-channel]')
  await expect(row).toBeVisible()
  await expect(row.getByLabel('Канал', { exact: true })).toBeVisible()
  await expect(row).toContainText('alice_ng')
  await expect(row).toContainText('Свежий пост Алисы')

  // Фильтр: каналы отдельно, переписок нет — подсказка. Все три вида — это «Все».
  await chip(page, /Личные/).click()
  await expect(row).toHaveCount(0)
  await expect(page.getByText('Личных переписок пока нет')).toBeVisible()
  await chip(page, /Группы/).click()
  await expect(page.getByText('Переписок пока нет', { exact: true })).toBeVisible()
  await chip(page, /Каналы/).click()
  await expect(row).toBeVisible()
  await expect(chip(page, /^Все$/)).toHaveAttribute('aria-pressed', 'true')
  await chip(page, /Каналы/).click()
  await expect(row).toBeVisible()
  await expect(chip(page, /Каналы/)).toHaveAttribute('aria-pressed', 'true')

  // После перезапуска — тот же канал (кнопка в профиле его помнит) и тот же фильтр.
  await page.reload()
  const open = page.getByTestId('profile-channel').filter({ visible: true })
  await expect(open).toHaveText('Открыть в мессенджере', { timeout: 30_000 })
  await open.click()
  await expect(page.getByTestId('channel-post').last()).toContainText('Свежий пост Алисы', {
    timeout: 30_000,
  })
  await page.keyboard.press('Escape')
  await expect(chip(page, /Каналы/)).toHaveAttribute('aria-pressed', 'true', {
    timeout: 30_000,
  })
  await expect(row).toBeVisible()

  // Полноэкранный мессенджер (узкое окно) — с тем же фильтром.
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(chip(page, /Каналы/)).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 800 })

  // «Не читать в мессенджере» из меню строки — канал уходит, вернуть можно тостом.
  await row.locator('.dots-btn').click()
  await page.getByText('Не читать в мессенджере').click()
  await expect(row).toHaveCount(0)
  await expect(page.getByText('Каналов пока нет')).toBeVisible()
  await onScreen(page).getByText('alice_ng больше не в мессенджере').click()
  await expect(row).toBeVisible()
})

test('новые публикации: счётчик в списке и черта в ленте', async ({ page }) => {
  test.setTimeout(120_000)
  await signIn(page)
  await readAliceInMessenger(page)
  // Прочитано три часа назад: два поста после — новые.
  await page.evaluate((address) => {
    type Store = { $patch: (p: unknown) => void; summaries: Record<string, { checkedAt: number }> }
    const app = (
      document.querySelector('#app') as unknown as {
        __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, Store> } } } }
      }
    ).__vue_app__
    const channels = app.config.globalProperties.$pinia._s.get('messenger-channels')!
    channels.$patch({
      doc: {
        v: 1,
        items: { [address]: { on: true, t: Date.now(), seen: Date.now() - 3 * 3600_000 } },
      },
    })
  }, ALICE)
  await callStore(page, 'messenger', 'openMessenger')

  const row = page.locator('[data-testid=chat-row][data-channel]')
  await expect(row.getByLabel('2 новые публикации')).toHaveText('2', { timeout: 30_000 })
  // В «Личных» видно, что в каналах есть новое.
  await chip(page, /Личные/).click()
  await expect(chip(page, /Каналы/)).toContainText('1')
  await chip(page, /^Все$/).click()

  await row.click()
  const divider = page.getByTestId('channel-new-divider')
  await expect(divider).toBeVisible({ timeout: 30_000 })
  // Черта — перед первым непрочитанным, вторым постом.
  const after = divider.locator('xpath=following-sibling::*[@data-testid="channel-post"][1]')
  await expect(after).toContainText('Заголовок второго')

  // Открыли — прочитано.
  await page.keyboard.press('Escape')
  await expect(row).toBeVisible()
  await expect(row.getByLabel(/новые публикации/)).toHaveCount(0)
})

// Автор с длинной лентой: текст, картинка, ролик Bastyon и ролик YouTube.
const CAROL = 'PCarozMockAddress22222222222222222'
const YT_ID = 'dQw4w9WgXcQ'
const LONG_FEED: MockNodeData = {
  profiles: [...DATA.profiles, { address: CAROL, name: 'carol_ng' }],
  posts: [
    ...Array.from({ length: 8 }, (_, i) => ({
      txid: `${i}`.repeat(64),
      address: CAROL,
      message: `Длинный пост ${i}. ${'Текст, который займёт несколько строк в ленте канала. '.repeat(4)}`,
      ago: (i + 2) * HOUR,
    })),
    {
      txid: 'e'.repeat(64),
      address: CAROL,
      message: 'Пост с картинкой',
      images: ['https://bastyon.com/images/e2e.jpg'],
      ago: 900,
    },
    {
      txid: 'f'.repeat(64),
      address: CAROL,
      message: `Клип https://www.youtube.com/watch?v=${YT_ID}`,
      ago: 600,
    },
    {
      txid: '9'.repeat(64),
      address: CAROL,
      type: 'video',
      url: VIDEO_URL,
      caption: 'Ролик Кэрол',
      message: 'Описание ролика',
      ago: 300,
    },
  ],
  comments: [],
  subscribes: [CAROL],
}

test('длинная лента: посты целиком, ролики открываются и играют', async ({ page }) => {
  skipWithoutWebKitMedia()
  test.setTimeout(120_000)
  await signIn(page, LONG_FEED)
  await useMockPeerTube(page)
  // Обложка YouTube: настоящая сеть в тестах закрыта.
  const PIXEL = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64'
  )
  await page.route('https://i.ytimg.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL })
  )
  await addChannel(page, CAROL)
  await callStore(page, 'messenger', 'openChannel', CAROL)

  const posts = page.getByTestId('channel-post')
  await expect(posts.last()).toContainText('Ролик Кэрол', { timeout: 30_000 })
  expect(await posts.count()).toBeGreaterThanOrEqual(10)
  await expectPostsWhole(page)

  // YouTube: обложка ролика, нажатие — окно поста, плеер запускает ролик сам.
  const youtube = page.getByTestId('channel-video').filter({ hasText: 'YouTube' })
  // Ссылку на ролик текстом не повторяем — его видно обложкой.
  const clip = posts.filter({ has: youtube })
  await expect(clip).toContainText('Клип')
  await expect(clip).not.toContainText('youtube.com')
  await expect(youtube.locator('img')).toHaveAttribute(
    'src',
    new RegExp(`i\\.ytimg\\.com/vi/${YT_ID}/`)
  )
  await youtube.click()
  await expect(page.locator(`iframe[src*="youtube.com/embed/${YT_ID}?autoplay=1"]`)).toHaveCount(
    1,
    { timeout: 15_000 }
  )
  await page.keyboard.press('Escape')
  await expect(page.locator('iframe[src*="autoplay=1"]')).toHaveCount(0)

  // Ролик Bastyon: кадр с сервера видео, в окне поста — сразу играет.
  const own = page.getByTestId('channel-video').filter({ hasNotText: 'YouTube' })
  await expect(own.locator('img')).toHaveAttribute('src', /\/static\/thumbnails\//, {
    timeout: 15_000,
  })
  await own.click()
  const video = page.locator(`${UI.modalContent} video`).first()
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime).catch(() => 0), {
      timeout: 20_000,
    })
    .toBeGreaterThan(0.5)
  // Ролик запустился сам, кадр-превью не показывали: заглушка превью над
  // играющим роликом мигала бы, пока его не закроют.
  await expect(
    page.locator(`${UI.modalContent} [data-styled-name="SC_VideoSkeleton"]`)
  ).toHaveCount(0)
  await page.keyboard.press('Escape')

  // Текст без ролика открывает пост без запуска видео — и ничего не сломалось.
  await posts.filter({ hasText: 'Длинный пост 0' }).click()
  await expect(page.locator(UI.modalContent).filter({ hasText: 'Длинный пост 0' })).toBeVisible()
})

test('вертикальный ролик в канале — обложка целиком, рамка по ролику', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, LONG_FEED)
  await useMockPeerTube(page, { portrait: true })
  await page.route('https://i.ytimg.com/**', (route) => route.abort())
  await addChannel(page, CAROL)
  await callStore(page, 'messenger', 'openChannel', CAROL)

  // Раньше рамка 16:9 с object-fit: cover — от вертикальной обложки
  // оставалась полоса из середины. Теперь рамка вертикальная (не выше
  // 560 px на телефоне), обложка — целиком.
  const own = page.getByTestId('channel-video').filter({ hasNotText: 'YouTube' })
  await expect(own.locator('img')).toHaveAttribute('src', /\/static\/thumbnails\//, {
    timeout: 30_000,
  })
  await expect(own).toHaveClass(/has-aspect/)
  const box = (await own.boundingBox())!
  expect(box.height).toBeGreaterThan(box.width)
  expect(box.height).toBeLessThanOrEqual(561)
  expect(await own.locator('img').evaluate((img) => getComputedStyle(img).objectFit)).toBe(
    'contain'
  )
})

test.describe('на телефоне', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('канал во весь экран, пост поверх, страница не уезжает вбок', async ({ page }) => {
    test.setTimeout(120_000)
    await signIn(page)
    await readAliceInMessenger(page)
    // Тост на телефоне — сверху, сразу под шапкой: кнопки шапки и поле ввода
    // с кнопками снизу он не закрывает (внизу он 4,5 с лежал на поле ввода).
    const toast = page
      .locator(UI.toast)
      .filter({ hasText: 'Публикации alice_ng теперь в мессенджере' })
    const headerBottom = await page
      .locator('body > #app header')
      .first()
      .evaluate((el) => el.getBoundingClientRect().bottom)
    // Тост въезжает сверху — меряем, когда анимация закончилась.
    await expect
      .poll(async () => (await toast.boundingBox())?.y ?? -1)
      .toBeGreaterThanOrEqual(headerBottom)
    const toastBox = (await toast.boundingBox())!
    expect(toastBox.y - headerBottom).toBeLessThanOrEqual(16)
    expect(toastBox.y + toastBox.height).toBeLessThan(844 / 2)
    // Сверху тост лежит поверх шапки окон во весь экран (пост, модалки) — его
    // закрывают крестиком, дальше проверяется раскладка без него.
    await toast.locator(UI.toastClose).click()
    await expect(toast).toBeHidden()
    await page.getByTestId('profile-channel').filter({ visible: true }).click()
    await checkChannelFeed(page)
    // Без пузырей: пост во всю ширину экрана.
    const box = await page.getByTestId('channel-post').last().boundingBox()
    expect(box?.x).toBe(0)
    expect(Math.round(box?.width ?? 0)).toBe(390)
    await expectPostsWhole(page)
    await openPostOnTop(page)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true)

    // «Написать автору» в шапке ничем не закрыт (крестик мессенджера — справа)
    // и вместо ленты открывает переписку с автором: её ещё нет — поле для
    // первого сообщения (комната появится с ним).
    const uncovered = (el: Element): boolean => {
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return !!hit && el.contains(hit)
    }
    const write = page.getByTestId('channel-write').filter({ visible: true })
    expect(await write.evaluate(uncovered)).toBe(true)
    await write.click()
    await expect(page.getByTestId('channel-feed')).toHaveCount(0)
    const hint = page.getByText(/Напишите первое сообщение/)
    await expect(hint).toBeVisible()
    expect(await hint.evaluate(uncovered)).toBe(true)
    const input = page.getByPlaceholder('Введите сообщение...').filter({ visible: true })
    expect(await input.evaluate(uncovered)).toBe(true)
  })

  test('канал виден сразу, а пока переписки грузятся — над ним «Загрузка диалогов»', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    // Сервер чатов не отвечает: первый синк большого аккаунта идёт минуты.
    await page.route('**/_matrix/**', () => {})
    await signIn(page)
    await addChannel(page, ALICE)
    await page.getByRole('navigation').getByRole('button', { name: 'Чаты', exact: true }).click()

    const loading = page.getByTestId('chats-loading')
    await expect(loading).toHaveText('Загрузка диалогов...', { timeout: 30_000 })
    await expect(page.locator('[data-testid=chat-row][data-channel]')).toContainText('alice_ng')
    // Ни подсказки «переписок нет», ни строки загрузки среди одних каналов.
    await chip(page, /Личные/).click()
    await expect(loading).toBeVisible()
    await expect(page.getByText('Личных переписок пока нет')).toHaveCount(0)
    await chip(page, /Личные/).click()
    await chip(page, /Каналы/).click()
    await expect(loading).toHaveCount(0)
  })
})

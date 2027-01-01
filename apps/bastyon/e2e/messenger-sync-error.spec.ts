import { test, expect, type Page, type Route } from '@playwright/test'
import { useMockNode, type MockNodeData } from './support/mock-node'

/**
 * Синк с сервером чатов не идёт: баннер говорит почему и даёт «Повторить»,
 * а отвергнутый сервером токен ведёт к новому входу, а не к вечной ошибке.
 * Сервер чатов подменён целиком — тест не ходит ни в какую сеть.
 */

const MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const ALICE = 'PXXwfNRT7hD6UYeQQMBXSoLsJH4xDdGc4D'
const DATA: MockNodeData = {
  profiles: [{ address: ALICE, name: 'alice_ng' }],
  posts: [],
  comments: [],
}

interface FakeMatrix {
  limited?: boolean
  logins: number
  syncs: number
  /** Что отвечать на правила уведомлений. */
  pushrules: 'ok' | 'fail'
  /** Токен, который сервер «забыл»: синк с ним — M_UNKNOWN_TOKEN. */
  revoked: string | null
  /** Вход отвечает, только когда этот промис выполнится. */
  loginGate: Promise<void> | null
}

async function fakeMatrix(page: Page): Promise<FakeMatrix> {
  const state: FakeMatrix = { logins: 0, syncs: 0, pushrules: 'ok', revoked: null, loginGate: null }
  const json = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
  await page.route('**/_matrix/**', async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 })
    if (path.endsWith('/versions')) return json(route, 200, { versions: ['v1.11'] })
    if (path.endsWith('/login')) {
      if (state.loginGate) await state.loginGate
      state.logins++
      if (state.limited)
        return json(route, 429, {
          errcode: 'M_LIMIT_EXCEEDED',
          error: 'private server response',
          retry_after_ms: 30000,
        })
      return json(route, 200, {
        access_token: `token-${state.logins}`,
        user_id: '@e2e:matrix.pocketnet.app',
        device_id: `DEV${state.logins}`,
      })
    }
    if (path.includes('/pushrules')) {
      return state.pushrules === 'ok'
        ? json(route, 200, { global: {} })
        : json(route, 502, { errcode: 'M_UNKNOWN', error: 'Bad gateway' })
    }
    if (path.endsWith('/filter')) return json(route, 200, { filter_id: '1' })
    if (path.endsWith('/sync')) {
      state.syncs++
      const auth = route.request().headers()['authorization'] ?? ''
      if (state.revoked === 'all' || (state.revoked && auth === `Bearer ${state.revoked}`)) {
        return json(route, 401, { errcode: 'M_UNKNOWN_TOKEN', error: 'Unknown token' })
      }
      // Длинный опрос: следующий синк отвечаем не сразу.
      if (url.searchParams.get('since')) await new Promise((r) => setTimeout(r, 2000))
      return json(route, 200, {
        next_batch: `s${Date.now()}`,
        rooms: { join: {}, invite: {}, leave: {} },
        account_data: { events: [] },
        presence: { events: [] },
      })
    }
    return json(route, 200, {})
  })
  return state
}

async function signIn(page: Page): Promise<void> {
  await useMockNode(page, DATA)
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await page.getByRole('button', { name: 'Войти' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Вход в аккаунт' })
  await dialog.locator('input, textarea').first().fill(MNEMONIC)
  // Закрытие формы может опережать resetMessenger, который закрывает виджет.
  // Дожидаемся начала фонового входа нового аккаунта, даже если ответ задержан.
  const login = page.waitForRequest('**/_matrix/**/login', { timeout: 30_000 })
  await dialog.getByRole('button', { name: 'Войти' }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
  await login
}

async function openMessenger(page: Page): Promise<void> {
  await page.evaluate(async () => {
    type Store = { openMessenger: () => Promise<void> }
    const app = (
      document.querySelector('#app') as unknown as {
        __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, Store> } } } }
      }
    ).__vue_app__
    await app.config.globalProperties.$pinia._s.get('messenger')!.openMessenger()
  })
}

test('сервер отвечает ошибкой — баннер говорит почему, «Повторить» поднимает синк', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const matrix = await fakeMatrix(page)
  matrix.pushrules = 'fail'
  await signIn(page)
  await openMessenger(page)

  const banner = page.getByTestId('sync-error')
  await expect(banner).toContainText('Ошибка синхронизации: сервер чатов ответил ошибкой 502', {
    timeout: 60_000,
  })
  await expect(banner).toContainText('HTTP 502 M_UNKNOWN')

  matrix.pushrules = 'ok'
  await banner.getByRole('button', { name: 'Повторить' }).click()
  await expect(banner).toBeHidden({ timeout: 30_000 })
  await expect(page.getByText('Загрузка диалогов')).toHaveCount(0, { timeout: 30_000 })
})

test('сервер отверг токен — мессенджер входит заново и синк идёт', async ({ page }) => {
  test.setTimeout(120_000)
  const matrix = await fakeMatrix(page)
  // Токен первого входа сервер не признаёт — как сессия, отозванная на сервере.
  matrix.revoked = 'token-1'
  await signIn(page)
  await openMessenger(page)

  await expect.poll(() => matrix.logins, { timeout: 60_000 }).toBe(2)
  await expect(page.getByTestId('sync-error')).toBeHidden({ timeout: 60_000 })
  await expect(page.getByText('Загрузка диалогов')).toHaveCount(0, { timeout: 30_000 })
})

test('пока сервер чатов не ответил — в шапке «Подключаюсь…», ответил — значок гаснет', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const matrix = await fakeMatrix(page)
  let answer!: () => void
  matrix.loginGate = new Promise((resolve) => (answer = resolve))
  await signIn(page)
  await openMessenger(page)

  const activity = page.getByTestId('messenger-activity')
  await expect(activity).toHaveAttribute('data-activity', 'connecting', { timeout: 30_000 })
  await expect(activity).toContainText('Подключаюсь…')

  answer()
  await expect(activity).toBeHidden({ timeout: 30_000 })
  await expect(page.getByTestId('sync-error')).toBeHidden()
})

test('после зависшего входа и восстановления сети синхронизация запускается автоматически', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.clock.install()
  const matrix = await fakeMatrix(page)
  let release!: () => void
  matrix.loginGate = new Promise((resolve) => (release = resolve))
  try {
    await signIn(page)
    await openMessenger(page)
    const activity = page.getByTestId('messenger-activity')
    await expect(activity).toHaveAttribute('data-activity', 'connecting')
    // Запрос входа завис. Следующая попытка уже получит ответ.
    matrix.loginGate = null
    await page.clock.fastForward(31000)
    await expect(activity).toHaveAttribute('data-activity', 'reconnecting')
    await page.clock.fastForward(6000)
    await expect.poll(() => matrix.syncs, { timeout: 15000 }).toBeGreaterThan(0)
    await expect(page.getByTestId('sync-error')).toBeHidden()
    await expect(activity).toBeHidden()
    expect(matrix.logins).toBe(1)
  } finally {
    release()
  }
})

test('сервер ограничил вход - безопасная диагностика и повтор после разрешенной паузы', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.clock.install()
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (value: string) => sessionStorage.setItem('copy', value) },
    })
  })
  const matrix = await fakeMatrix(page)
  matrix.limited = true
  await signIn(page)
  await openMessenger(page)
  await expect.poll(() => matrix.logins).toBe(1)
  await page.clock.fastForward(13000)
  const banner = page.getByTestId('sync-error')
  await expect(banner).toContainText('Сервер чатов временно ограничил вход')
  await expect(banner.getByRole('button', { name: 'Повторить' })).toHaveCount(0)
  await banner.getByRole('button', { name: 'Скопировать для поддержки' }).click()
  const copy = await page.evaluate(() => sessionStorage.getItem('copy'))
  expect(copy).toMatch(
    /^login HTTP 429 M_LIMIT_EXCEEDED route=direct request=\d+ms retry=30000ms \| Bastyon [\d.]+ web \| [\dT:.-]+Z$/
  )
  await expect(banner).toContainText(copy!)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await openMessenger(page)
  expect(matrix.logins).toBe(1)
  let release!: () => void
  matrix.limited = false
  matrix.loginGate = new Promise((resolve) => (release = resolve))
  try {
    const retry = page.waitForRequest('**/_matrix/**/login')
    await page.clock.fastForward(18000)
    await retry
    await expect(banner).toContainText(copy!)
  } finally {
    release()
  }
  await expect.poll(() => matrix.syncs).toBeGreaterThan(0)
  await expect(banner).toBeHidden()
  expect(matrix.logins).toBe(2)
})

for (const mode of ['timeout', 'logout', 'twice'])
  test('Matrix startup ' + mode, async ({ page }) => {
    await page.clock.install()
    const matrix = await fakeMatrix(page)
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let hits = 0
    if (mode === 'twice') matrix.revoked = 'all'
    else
      await page.route('**/_matrix/client/versions*', async (route) => {
        hits++
        await gate
        await route.fulfill({ json: { versions: ['v1.11'] } }).catch(() => {})
      })
    await signIn(page)
    await openMessenger(page)
    if (mode === 'twice') {
      await expect.poll(() => matrix.syncs, { timeout: 20000 }).toBe(2)
      await page.waitForTimeout(500)
      matrix.revoked = null
      await page.clock.fastForward(75000)
      await expect.poll(() => matrix.logins).toBe(3)
      await expect.poll(() => matrix.syncs).toBeGreaterThan(2)
    } else {
      await expect.poll(() => hits, { timeout: 20000 }).toBeGreaterThan(0)
      try {
        if (mode === 'logout') {
          await page.evaluate(() => {
            const app = (
              document.querySelector('#app') as unknown as {
                __vue_app__: {
                  config: {
                    globalProperties: { $pinia: { _s: Map<string, { logout: () => void }> } }
                  }
                }
              }
            ).__vue_app__
            app.config.globalProperties.$pinia._s.get('messenger')!.logout()
          })
        } else {
          await page.clock.fastForward(65000)
          await expect.poll(() => matrix.syncs, { timeout: 10000 }).toBeGreaterThan(0)
        }
      } finally {
        release()
      }
      if (mode === 'logout') {
        await page.waitForTimeout(1500)
        expect(matrix.syncs).toBe(0)
      }
    }
  })

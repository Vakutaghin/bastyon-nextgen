import { expect, type Browser, type Page } from '@playwright/test'
import { useMockNode, type MockNodeData } from './mock-node'

// Живые тесты мессенджера на своём Synapse (см. шапку matrix-receipts.live.spec.ts):
// новые аккаунты, вход, личный чат, отправка, matrix-клиент страницы.

const BASE = process.env.E2E_SYNAPSE_URL

export interface Account {
  mnemonic: string
  address: string
  /** Открытые ключи мессенджера для профиля (`k`). */
  keys: string
}

/** Новые аккаунты — ключами самого приложения, как при регистрации. */
export async function newAccounts(browser: Browser, count: number): Promise<Account[]> {
  const page = await browser.newPage({ baseURL: BASE })
  await useMockNode(page, { profiles: [], posts: [], comments: [] })
  await page.goto('/')
  const accounts = await page.evaluate(async (n) => {
    const keyGen = await import('/src/blockchain/core/keys/key-generator.ts')
    const addresses = await import('/src/blockchain/core/addresses/address-generator.ts')
    return Array.from({ length: n }, () => {
      const mnemonic = String(keyGen.generateMnemonic())
      const keyPair = keyGen.generateKeyPairFromMnemonic(mnemonic)
      return {
        mnemonic,
        address: addresses.generatePocketnetAddress(keyPair.publicKey).address,
        keys: keyGen
          .deriveMessengerKeys(keyPair.privateKey)
          .map((k: { public: string }) => k.public)
          .join(','),
      }
    })
  }, count)
  await page.close()
  return accounts
}

export async function signedIn(
  browser: Browser,
  account: Account,
  data: MockNodeData
): Promise<Page> {
  const context = await browser.newContext({ baseURL: BASE, locale: 'ru-RU' })
  const page = await context.newPage()
  // Подменный узел закрывает `/_matrix` целиком, чтобы тесты не входили на
  // боевой сервер чатов: сюда пускаем только свой Synapse за E2E_SYNAPSE_URL.
  await useMockNode(page, data, (url) => url.startsWith(`${BASE}/_matrix/`))
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await page.getByRole('button', { name: 'Войти' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Вход в аккаунт' })
  await dialog.locator('input, textarea').first().fill(account.mnemonic)
  await dialog.getByRole('button', { name: 'Войти' }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
  return page
}

/**
 * Открыть личный чат из профиля собеседника. У нового сразу поле ввода, а
 * комната создаётся первым сообщением; существующий открывается сразу — и
 * сразу после запуска, пока не пришёл первый синк.
 */
/**
 * `invited` — собеседник уже написал первым: чат открывается приглашением,
 * его принимают в окне чата (chat-invite), сам он не вступает.
 */
export async function openChatWith(
  page: Page,
  partner: Account,
  isNew: boolean,
  opts: { invited?: boolean } = {}
): Promise<void> {
  await page.goto(`/${partner.address}`)
  await page.getByRole('button', { name: 'Начать чат' }).first().click()
  if (isNew) await expect(page.getByText(/Напишите первое сообщение/)).toBeVisible()
  if (opts.invited) {
    await expect(page.getByTestId('chat-invite')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByPlaceholder('Введите сообщение...')).toHaveCount(0)
    await page.getByTestId('invite-accept').click()
  }
  await expect(page.getByPlaceholder('Введите сообщение...')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('button', { name: 'Начать чат' })).toHaveCount(1)
}

export async function send(page: Page, text: string): Promise<void> {
  const input = page.getByPlaceholder('Введите сообщение...')
  await expect(input).toBeVisible({ timeout: 60_000 })
  await input.fill(text)
  await page.getByRole('button', { name: 'Отправить сообщение' }).click()
}

/** Matrix-id аккаунта на тестовом Synapse (server_name как у прода). */
export function matrixId(address: string): string {
  return `@${Buffer.from(address).toString('hex')}:matrix.pocketnet.app`
}

/** Ждёт первый синк matrix-клиента страницы. */
export async function matrixReady(page: Page): Promise<void> {
  await page.waitForSelector('#app > *', { timeout: 30_000 })
  const state = () =>
    page.evaluate(async () => {
      const { matrixService } = await import('/src/features/messenger/services/matrix-service.ts')
      const app = (
        document.querySelector('#app') as unknown as {
          __vue_app__: {
            config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
          }
        }
      ).__vue_app__
      const ui = app.config.globalProperties.$pinia._s.get('messenger-ui')
      return {
        synced: !!matrixService.getClient()?.isInitialSyncComplete?.(),
        syncState: ui?.syncState,
        syncError: ui?.syncError,
      }
    })
  try {
    await expect.poll(async () => (await state()).synced, { timeout: 120_000 }).toBe(true)
  } catch (e) {
    console.warn('matrix not ready:', JSON.stringify(await state()))
    throw e
  }
}

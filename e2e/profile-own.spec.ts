import { test, expect, type Page } from '@playwright/test'
import { useMockNode, type MockNodeData } from './support/mock-node'

/**
 * Свой профиль и свои посты: написать себе и оформить платную подписку на
 * себя нельзя — кнопок нет. Обложка — только своя у автора: без неё полосы
 * вверху нет. У чужого профиля всё на месте.
 */

const MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const ALICE = 'PXXwfNRT7hD6UYeQQMBXSoLsJH4xDdGc4D'
// Адрес тест-мнемоника: профиль должен быть у ноды до входа, иначе своя
// страница — «Регистрация в процессе».
const ME = 'PBXC5v3VYuYMCT5nQKNd1VJp2oMqccKtPy'
const COVER = 'https://cover.example.org/alice.jpg'

async function signIn(page: Page, data: MockNodeData): Promise<void> {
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

function makeData(): MockNodeData {
  return {
    profiles: [
      { address: ALICE, name: 'alice_ng' },
      { address: ME, name: 'me_ng' },
    ],
    posts: [
      { txid: 'a'.repeat(64), address: ALICE, message: 'Пост Алисы', ago: 600 },
      { txid: 'b'.repeat(64), address: ME, message: 'Мой пост', ago: 300 },
    ],
    comments: [],
    // Цена есть у обоих: на своём профиле кнопки нет не из-за её отсутствия.
    settings: { [ALICE]: { cover: COVER, paidsubscription: 10 }, [ME]: { paidsubscription: 5 } },
  }
}

test.beforeEach(async ({ page }) => {
  // Обложка Алисы — настоящая картинка: иначе она не загрузится и полосы не будет.
  await page.route(COVER, (route) =>
    route.fulfill({ path: 'e2e/fixtures/test-video.jpg', contentType: 'image/jpeg' })
  )
})

test('свой профиль — без «Начать чат», платной подписки и пустой обложки', async ({ page }) => {
  const data = makeData()
  await signIn(page, data)

  await page.goto(`/${ME}`)
  await expect(page.getByRole('button', { name: 'Редактировать профиль' })).toBeVisible({
    timeout: 30_000,
  })
  await expect(page.locator('.post-card').filter({ hasText: 'Мой пост' })).toBeVisible({
    timeout: 30_000,
  })
  await expect(page.getByRole('button', { name: 'Начать чат' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Платная подписка/ })).toHaveCount(0)
  await expect(page.getByTestId('profile-cover')).toHaveCount(0)
})

test('чужой профиль — обложка, чат и платная подписка на месте', async ({ page }) => {
  const data = makeData()
  await signIn(page, data)

  await page.goto(`/${ALICE}`)
  await expect(page.getByTestId('profile-cover')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('profile-cover').locator('img')).toHaveAttribute('src', COVER)
  await expect(page.getByRole('button', { name: 'Начать чат' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /Платная подписка/ })).toBeVisible()
})

test('чужой профиль без обложки — без полосы', async ({ page }) => {
  const data = makeData()
  delete data.settings![ALICE]!.cover
  await signIn(page, data)

  await page.goto(`/${ALICE}`)
  await expect(page.getByRole('button', { name: /Платная подписка/ })).toBeVisible({
    timeout: 30_000,
  })
  await expect(page.getByTestId('profile-cover')).toHaveCount(0)
})

test('в ленте кнопка чата — только у чужих постов', async ({ page }) => {
  const data = makeData()
  await signIn(page, data)

  await page.goto(`/${ME}`)
  const mine = page.locator('.post-card').filter({ hasText: 'Мой пост' }).first()
  await expect(mine).toBeVisible({ timeout: 30_000 })
  await expect(mine.getByRole('button', { name: 'Начать чат' })).toHaveCount(0)

  await page.goto(`/${ALICE}`)
  const hers = page.locator('.post-card').filter({ hasText: 'Пост Алисы' }).first()
  await expect(hers).toBeVisible({ timeout: 30_000 })
  await expect(hers.getByRole('button', { name: 'Начать чат' })).toBeVisible()
})

test('редактор в ленте и профиле сохраняет черновик при отмене правки и репоста', async ({
  page,
}) => {
  await signIn(page, makeData())
  const create = page.getByRole('button', { name: 'Создать пост' }).first()
  const dialog = page.getByRole('dialog', { name: 'Новый пост' })
  const field = page.getByRole('textbox', { name: 'Что у вас нового?' })
  const draft = 'План прогулки по набережной'
  const home = page.url()
  await create.click()
  await dialog.getByRole('textbox', { name: 'Что у вас нового?' }).fill(draft)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(home)

  await page.goto(`/${ME}`)
  const mine = page.locator('.post-card').filter({ hasText: 'Мой пост' }).first()
  await expect(mine).toBeVisible({ timeout: 30000 })
  const profile = page.url()
  await mine.getByRole('button', { name: 'Изменить', exact: true }).click()
  const edit = page.getByRole('dialog', { name: 'Редактирование поста' })
  await expect(edit.getByRole('textbox', { name: 'Что у вас нового?' })).toHaveValue('Мой пост')
  await field.fill('Правка без сохранения')
  await page.keyboard.press('Escape')
  await expect(edit).toBeHidden()
  await expect(page).toHaveURL(profile)
  await expect(mine).toContainText('Мой пост')

  await mine.getByRole('button', { name: 'Репост', exact: true }).click()
  const repost = page.getByRole('dialog', { name: 'Репост' })
  await expect(repost).toContainText('Мой пост')
  await expect(field).toHaveValue('')
  await field.fill('Комментарий к репосту')
  await page.keyboard.press('Escape')
  await expect(repost).toBeHidden()
  await expect(page).toHaveURL(profile)

  await create.click()
  await expect(dialog.getByRole('textbox', { name: 'Что у вас нового?' })).toHaveValue(draft)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(profile)
})

test('полноэкранный редактор возвращает из /compose в свой профиль и восстанавливает текст', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, makeData())
  await page.goto(`/${ME}`)
  const create = page.getByRole('button', { name: 'Создать пост' }).first()
  await expect(create).toBeVisible({ timeout: 30000 })
  // Только выбор страницы вместо окна. Нативную клавиатуру проверяем на устройстве.
  await page.evaluate(() => {
    const { Capacitor } = window as unknown as {
      Capacitor: { isNativePlatform: () => boolean; getPlatform: () => string }
    }
    Capacitor.isNativePlatform = () => true
    Capacitor.getPlatform = () => 'android'
  })
  const profile = page.url()
  await create.click()
  await expect(page).toHaveURL(/\/compose$/)
  const field = page.getByRole('textbox', { name: 'Что у вас нового?' })
  await field.fill('Прогулка по городу')
  await page.goBack()
  await expect(page).toHaveURL(profile)
  await expect(create).toBeVisible()
  await create.click()
  await expect(field).toHaveValue('Прогулка по городу')
})

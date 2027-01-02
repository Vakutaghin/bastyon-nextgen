import { chooseOption } from './support/choose-option'
import { test, expect, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { patchStore } from './support/orbit-store'

const me = 'POrbitGarden111111111111111111111'
const visitor = 'POrbitVisitor11111111111111111111'
const entry = '/src/designs/orbit/feed.html#/'
const address = '0x' + 'a'.repeat(40)
const image = 'https://studio.invalid/new.png'
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#5385ef"/><circle cx="21" cy="24" r="12" fill="white"/></svg>'
const account = { address: me, name: 'garden', id: 1, a: 'Сад', l: 'ru' }

async function setup(page: Page, width = 1440, sender = 'return "a".repeat(64)') {
  await page.setViewportSize({ width, height: 860 })
  await page.addInitScript(() => localStorage.setItem('bastyon_locale', 'ru'))
  await useMockNode(page, {
    profiles: [
      { address: me, name: 'garden', about: 'Сад' },
      { address: visitor, name: 'visitor' },
    ],
    posts: [{ address: me, txid: 'b'.repeat(64), message: 'Первая запись' }],
    comments: [],
  })
  await page.route(/\/actions\/profile-update-action\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export async function updateUserProfileInfo(input) {
      sessionStorage.setItem('sent',JSON.stringify(input))
      sessionStorage.setItem('count',String(Number(sessionStorage.getItem('count'))+1))
      ${sender}
    }`,
    })
  )
  await page.route(/\/services\/image-upload-service\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export async function uploadImage(data) {
      if (!data.startsWith("data:image/")) throw Error()
      sessionStorage.setItem('uploads',String(Number(sessionStorage.getItem('uploads'))+1))
      return '${image}'
    }
    export async function uploadImages(){throw Error()}`,
    })
  )
  await page.route(image, (route) => route.fulfill({ contentType: 'image/svg+xml', body: svg }))
  await page.goto(entry + me)
  const bio = page.getByTestId('profile-bio')
  await expect(bio).toContainText('Сад')
  await expect(bio.getByTestId('profile-edit')).toHaveCount(0)
  await patchStore(page, 'auth', {
    address: me,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: account,
  })
  const edit = bio.getByRole('button', { name: 'Редактировать профиль' })
  await edit.click()
  const dialog = page.getByRole('dialog', { name: 'Редактировать профиль' })
  const save = dialog.getByRole('button', { name: 'Сохранить' })
  const name = dialog.getByLabel('Имя', { exact: true })
  const about = dialog.getByLabel('О себе', { exact: true })
  const site = dialog.getByLabel('Сайт', { exact: true })
  const language = dialog.getByRole('combobox', { name: 'Язык контента' })
  const budget = dialog.getByTestId('profile-budget')
  const picker = dialog.locator('input[type=file]')
  const photo = async () => {
    const chooser = page.waitForEvent('filechooser')
    await dialog.getByRole('button', { name: 'Сменить аватар' }).click()
    await (
      await chooser
    ).setFiles({ name: 'garden.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) })
    await expect(budget).toContainText('После загрузки аватара')
  }
  await expect(save).toBeDisabled()
  return { bio, edit, dialog, save, name, about, site, budget, language, picker, photo }
}
test('Смена аватара и имени в шапке, профиле и редакторе, затем удаление фото', async ({
  page,
}) => {
  const { bio, edit, dialog, save, name, photo } = await setup(page)
  await name.fill('garden_2')
  await photo()
  await save.click()
  await expect(dialog).toBeHidden()
  await expect(bio.getByRole('heading')).toHaveText('garden_2')
  await expect(bio.locator('.portrait img')).toHaveAttribute('src', image)
  await expect(
    page
      .locator('header')
      .filter({ hasText: 'garden_2' })
      .locator('img[src="' + image + '"]')
      .first()
  ).toBeVisible()
  await edit.click()
  await expect(name).toHaveValue('garden_2')
  await expect(save).toBeDisabled()
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  await save.click()
  await expect(dialog).toBeHidden()
  await expect(bio.locator('.portrait img')).toHaveCount(0)
  await expect(page.locator('header img[src="' + image + '"]')).toHaveCount(0)
  expect(await page.evaluate(() => sessionStorage.getItem('uploads'))).toBe('1')
})
test('Описание, сайт, язык и кошелек сохраняются до блока при повторном входе в профиль', async ({
  page,
}) => {
  const { bio, edit, dialog, save, about, site, language } = await setup(page, 320)
  await about.fill('Цветение яблонь')
  await site.fill('garden.example.org')
  await chooseOption(language, 'en')
  await dialog.locator('summary').click()
  await chooseOption(dialog.getByRole('combobox', { name: 'Валюта' }), 'eth')
  const wallet = dialog.getByPlaceholder('Адрес кошелька')
  await wallet.fill('abc')
  await wallet.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('Ethereum')
  await wallet.fill(address)
  await dialog.getByRole('button', { name: 'Добавить' }).click()
  await expect(dialog.getByRole('listitem')).toContainText(address)
  expect(
    await dialog.evaluate((el) =>
      Array.from(el.querySelectorAll('div')).every((d) => d.scrollWidth <= d.clientWidth + 1)
    )
  ).toBe(true)
  await wallet.fill(address)
  await wallet.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('Этот адрес уже есть')
  await wallet.clear()
  await save.click()
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('sent')!))).toEqual({
    name: 'garden',
    about: 'Цветение яблонь',
    image: '',
    site: 'garden.example.org',
    language: 'en',
    addresses: [{ currency: 'eth', address }],
  })
  await page.goto(entry + visitor)
  await expect(bio).toContainText('visitor')
  await expect(edit).toHaveCount(0)
  await page.goto(entry + me)
  await expect(page.getByTestId('profile-feed')).toContainText('Первая запись')
  await expect(bio).toContainText('Цветение яблонь')
  await bio.locator('summary').click()
  await expect(bio.getByRole('link', { name: 'garden.example.org' })).toHaveAttribute(
    'href',
    'https://garden.example.org'
  )
  await edit.click()
  await expect(language).toHaveJSProperty('value', 'en')
  await expect(save).toBeDisabled()
  await dialog.locator('summary').click()
  await dialog.getByRole('button', { name: 'Удалить адрес' }).click()
  await expect(save).toBeEnabled()
  await dialog.getByRole('button', { name: 'Отмена' }).click()
  await edit.click()
  await dialog.locator('summary').click()
  await expect(dialog.getByRole('listitem')).toContainText(address)
})
test('Проверка имени, формата фото, байтов UTF-8 и точного размера после загрузки', async ({
  page,
}) => {
  const { dialog, name, about, save, budget, picker, photo, site } = await setup(page, 390)
  await name.fill('visitor')
  await save.click()
  await expect(page.locator('#ui-layers').getByText('Это имя уже занято')).toBeVisible()
  await name.fill('garden')
  await picker.setInputFiles({
    name: 'data.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('bad'),
  })
  await expect(page.locator('#ui-layers').getByText(/Не удалось открыть картинку/)).toBeVisible()
  await about.fill('я'.repeat(593) + 'x')
  await expect(budget).toContainText('Свободно 0 байт')
  await site.fill('y')
  await expect(budget).toContainText('превышен на 1 байт')
  await expect(save).toBeDisabled()
  await site.clear()
  await photo()
  await save.click()
  await expect(budget).toContainText('превышен на ' + image.length + ' байт')
  await expect(save).toBeDisabled()
  expect(await page.evaluate(() => sessionStorage.getItem('sent'))).toBeNull()
  await about.fill('Сад весной')
  await save.click()
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => sessionStorage.getItem('uploads'))).toBe('1')
})
test('Отказ отправителя оставляет черновик, повтор не дублирует транзакцию', async ({ page }) => {
  const { dialog, about, save } = await setup(
    page,
    820,
    `
    if (sessionStorage.getItem('count') === '1') throw Error()
    await new Promise(resolve => window.finishSave = resolve)
    return 'c'.repeat(64)`
  )
  await about.fill('Новая запись')
  await save.click()
  await expect(page.locator('#ui-layers').getByText('Не удалось обновить профиль')).toBeVisible()
  await expect(about).toHaveValue('Новая запись')
  await save.click()
  await expect(save).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await page.waitForFunction(() => typeof Reflect.get(window, 'finishSave') === 'function')
  await page.evaluate(() => (window as unknown as { finishSave: () => void }).finishSave())
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => sessionStorage.getItem('count'))).toBe('2')
})
test('Смена аккаунта во время проверки имени отменяет отправку', async ({ page }) => {
  const { dialog, name, save } = await setup(page)
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/getuseraddress', async (route) => {
    await delayed
    await route.fallback()
  })
  const request = page.waitForRequest('**/getuseraddress')
  await name.fill('garden_2')
  await save.click()
  await request
  const response = page.waitForResponse('**/getuseraddress')
  await patchStore(page, 'auth', {
    address: visitor,
    userProfile: { address: visitor, id: 2, name: 'visitor' },
  })
  await expect(dialog).toBeHidden()
  release()
  await response
  await page.goto(entry + visitor)
  await expect(page.getByTestId('profile-bio')).toContainText('visitor')
  expect(await page.evaluate(() => sessionStorage.getItem('sent'))).toBeNull()
})
test('Уже отправленная правка принадлежит прежнему аккаунту при позднем ответе', async ({
  page,
}) => {
  const { dialog, about, save } = await setup(
    page,
    390,
    `
    await new Promise(resolve => window.finishSave = resolve)
    return 'd'.repeat(64)`
  )
  await about.fill('Новая запись')
  await save.click()
  await page.waitForFunction(() => 'finishSave' in window)
  await patchStore(page, 'auth', {
    address: visitor,
    userProfile: { address: visitor, id: 2, name: 'visitor', a: 'Другое описание' },
  })
  await expect(dialog).toBeHidden()
  await page.waitForFunction(() => typeof Reflect.get(window, 'finishSave') === 'function')
  await page.evaluate(() => (window as unknown as { finishSave: () => void }).finishSave())
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), 'BST_PENDING_PROFILE_' + me))
    .toContain('Новая запись')
  expect(
    await page.evaluate((key) => localStorage.getItem(key), 'BST_PENDING_PROFILE_' + visitor)
  ).toBeNull()
  await page.goto(entry + visitor)
  await expect(page.getByTestId('profile-bio')).not.toContainText('Новая запись')
})

test('Поздняя загрузка профиля дополняет черновик сайтом и кошельками', async ({ page }) => {
  const { about, edit, site, dialog, save } = await setup(page)
  await dialog.getByRole('button', { name: 'Отмена' }).click()
  await page.goto(entry + visitor)
  await expect(page.getByTestId('profile-bio')).toContainText('visitor')
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  const wallets = [{ currency: 'eth', address }]
  await page.route('**/getuserprofile', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    await delayed
    await route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        result: 'success',
        data: [{ ...account, a: 'Описание от ноды', s: 'example.org', b: JSON.stringify(wallets) }],
      },
    })
  })
  await page.goto(entry + me)
  await edit.click()
  await about.fill('Свой текст')
  release()
  await expect(site).toHaveValue('example.org')
  await expect(about).toHaveValue('Свой текст')
  await save.click()
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('sent')!))).toMatchObject({
    site: 'example.org',
    about: 'Свой текст',
    addresses: wallets,
  })
})

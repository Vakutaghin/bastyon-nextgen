import { expect, test, type Page } from '@playwright/test'
import { useMockNode, type MockNodeData } from './support/mock-node'

const entry = '/src/designs/orbit/feed.html'
const address = 'POrbitSampleAuthor1111111111111111'
const data: MockNodeData = {
  profiles: [{ address, name: 'Студия полевых заметок', reputation: 151 }],
  posts: [
    {
      address,
      txid: 'a'.repeat(64),
      caption: 'Как свет меняет город',
      message:
        'Городское освещение меняется в течение ночи. В этом наблюдении мы сравнили три района в разное время суток.',
      tags: ['наука', 'технологии', 'город'],
      scores: 18,
      comments: 3,
      language: 'ru',
    },
    { address, txid: 'b'.repeat(64), message: 'Наблюдение', tags: ['наука'], language: 'ru' },
    {
      address,
      txid: 'c'.repeat(64),
      message: 'Закрытый текст',
      caption: 'Закрытый заголовок',
      settings: { f: '1' },
      tags: ['тайна'],
      images: ['https://example.invalid/private.png'],
    },
    { address, txid: 'd'.repeat(64), message: 'Прогулка по парку', tags: ['лес'] },
    {
      address,
      txid: 'e'.repeat(64),
      message: 'A day in the city',
      language: 'en',
      tags: ['technology', 'science', 'city'],
    },
  ],
  comments: [],
  tags: ['город', 'прогулка', 'искусство'],
}
async function start(page: Page, width: number, fixtures = data) {
  await page.setViewportSize({ width, height: 850 })
  await page.addInitScript(() => localStorage.setItem('bastyon_locale', 'ru'))
  await useMockNode(page, fixtures)
  await page.goto(entry)
}
for (const width of [320, 390, 820, 1024, 1440]) {
  test('Лента гостя и категории на ширине ' + width, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    await start(page, width)
    const main = page.getByRole('main')
    await expect(main.getByText('Как свет меняет город')).toBeVisible({ timeout: 20000 })
    await expect(main.locator('article')).toHaveCount(4)
    // Фон на всю высоту ленты с attachment: fixed вызывает перерисовку на каждом кадре.
    await expect(page.locator('[data-mode][data-width]')).not.toHaveCSS(
      'background-attachment',
      /fixed/
    )
    await expect(main.getByText(/Закрытый|тайна/)).toHaveCount(0)
    await expect(main.locator('img[src*="private"]')).toHaveCount(0)
    await expect(main.getByText(/только подписчикам/)).toBeVisible()
    await expect(main.getByText('#наука', { exact: true })).toHaveCount(1)
    await expect(main.getByText('#технологии', { exact: true })).toHaveCount(0)
    await expect(main.getByText('Наука/Технологии')).toBeVisible()
    await expect(main.getByRole('link', { name: 'Открыть пост' }).first()).toHaveAttribute(
      'href',
      '#/post/' + 'a'.repeat(64)
    )
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true)
    await main.getByRole('button', { name: 'Категории', exact: true }).click()
    const dialog = page.getByRole('dialog')
    const row = dialog.getByRole('switch', { name: 'Наука/Технологии' })
    await expect(row).toBeVisible()
    expect(
      await row.evaluate(
        (el) =>
          el.getBoundingClientRect().right <
          el.parentElement!.lastElementChild!.getBoundingClientRect().left
      )
    ).toBe(true)
    await dialog.getByRole('button', { name: 'Исключить из ленты Наука/Технологии' }).click()
    await page.keyboard.press('Escape')
    await expect(main.getByText('Прогулка по парку')).toBeVisible()
    await expect(main.getByText('Наблюдение')).toHaveCount(0)
    await expect(main.getByText('Как свет меняет город')).toHaveCount(0)
    await main.getByRole('button', { name: 'Снять исключение Наука/Технологии' }).click()
    await expect(main.getByText('Наблюдение')).toBeVisible()
    expect(errors).toEqual([])
  })
}

test('Свои группы и отдельные теги сохраняются независимо', async ({ page }) => {
  await start(page, 390)
  const main = page.getByRole('main')
  const dialog = page.getByRole('dialog').last()
  const button = (name: string) => dialog.getByRole('button', { name, exact: true })
  await main.getByRole('button', { name: /Категории/ }).click()
  await button('Добавить категорию').click()
  await dialog.getByRole('textbox').first().fill('Лето')
  await dialog.getByRole('textbox').last().fill('#лес озеро ЛЕС')
  await expect(dialog.getByText('#лес #озеро')).toBeVisible()
  await button('Добавить').click()
  await expect(dialog.getByRole('switch', { name: 'Лето' })).toBeChecked()
  await button('Исключить из ленты Лето').click()
  await button('Изменить категорию Лето').click()
  await dialog.getByRole('textbox').first().fill('Природа')
  await button('Сохранить').click()
  await expect(button('Снять исключение Природа')).toHaveAttribute('aria-pressed', 'true')
  await button('Закрыть').click()
  await main.getByRole('button', { name: 'Теги', exact: true }).click()
  await dialog.getByRole('button', { name: /#город/ }).click()
  await button('Добавить теги').click()
  await dialog.getByRole('textbox').fill('#маршрут, Город')
  await button('Добавить').click()
  await expect(button('#маршрут')).toBeVisible()
  await button('Закрыть').click()
  await page.reload()
  await expect(main.getByRole('button', { name: 'Снять исключение Природа' })).toBeVisible()
  await expect(main.getByRole('button', { name: '#маршрут' })).toBeVisible()
  await main.getByRole('button', { name: /Категории/ }).click()
  await button('Удалить Природа').click()
  await button('Отмена').click()
  await button('Удалить Природа').click()
  await button('Удалить').click()
  await expect(dialog.getByRole('switch', { name: 'Природа', exact: true })).toHaveCount(0)
  await button('Закрыть').click()
  await main.getByRole('button', { name: /Теги/ }).click()
  await button('Сбросить теги').click()
  await button('Закрыть').click()
  await expect(main.getByRole('button', { name: '#маршрут' })).toHaveCount(0)
})

test('Все теги проверяются и на ответе старой ноды, режим сохраняется', async ({ page }) => {
  await start(page, 390)
  const main = page.getByRole('main')
  const dialog = page.getByRole('dialog').last()
  const button = (name: string) => dialog.getByRole('button', { name, exact: true })
  await main.getByRole('button', { name: 'Теги', exact: true }).click()
  await button('Добавить теги').click()
  await dialog.getByRole('textbox').fill('#наука #город')
  await button('Добавить').click()
  await button('Все теги').click()
  await button('Закрыть').click()
  await expect(main.getByText('Как свет меняет город')).toBeVisible()
  await expect(main.getByText('Наблюдение')).toHaveCount(0)
  await page.reload()
  await main.getByRole('button', { name: 'Все теги', exact: true }).click()
  await expect(button('Все теги')).toHaveAttribute('aria-pressed', 'true')
  await button('Любой тег').click()
  await button('Закрыть').click()
  await expect(main.getByText('Наблюдение')).toBeVisible()
})

test('Языки, репутация и сортировка меняют запросы ленты', async ({ page }) => {
  await start(page, 820)
  const main = page.getByRole('main')
  await expect(main.getByText('Как свет меняет город')).toBeVisible()
  await expect(main.getByText('A day in the city')).toHaveCount(0)
  await main.getByRole('button', { name: /и язык ленты/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'English' }).click()
  await expect(main.getByText('A day in the city')).toHaveCount(1)
  await expect(main.getByText('Как свет меняет город')).toHaveCount(1)
  const english = main.locator('article').filter({ hasText: 'A day in the city' })
  await expect(english.getByText('Наука/Технологии')).toHaveCount(1)
  await expect(english.getByText('#city')).toHaveCount(1)
  await dialog.getByRole('spinbutton').fill('22222')
  await dialog.getByRole('spinbutton').press('Enter')
  await expect(main.getByText('Как свет меняет город')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Любая' }).click()
  const top = page.waitForRequest((req) => req.url().endsWith('/gettopfeed'))
  await dialog.getByRole('switch', { name: 'Сначала лучшее' }).click()
  await top
  await expect(dialog.getByRole('switch', { name: 'Новые посты сразу' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(main.getByText('Как свет меняет город')).toBeVisible()
})

test('Длинный текст, ссылка и временный тег карточки', async ({ page }) => {
  const text = 'Длинная запись. '.repeat(80) + 'Конец записи'
  await start(page, 390, {
    ...data,
    posts: [
      {
        address,
        txid: 'a'.repeat(64),
        message: text,
        url: 'https://example.invalid/article',
        tags: ['тестовый'],
      },
    ],
  })
  const card = page.locator('article')
  await expect(card.getByText(/Конец записи/)).toHaveCount(0)
  await card.getByRole('button', { name: 'Показать полностью' }).click()
  await expect(card.getByText(/Конец записи/)).toBeVisible()
  await expect(card.getByRole('link', { name: 'https://example.invalid/article' })).toHaveAttribute(
    'draggable',
    'false'
  )
  await card.getByRole('button', { name: '#тестовый' }).click()
  const button = page.getByRole('button', { name: 'Сбросить фильтр тестовый' })
  await expect(button).toBeVisible()
  await page.reload()
  await expect(card.getByRole('button', { name: '#тестовый' })).toBeVisible()
  await expect(button).toHaveCount(0)
})

test('Чтение поверх ленты сохраняет позицию и полные адреса', async ({ page }) => {
  const url = 'https://example.invalid/' + 'link'.repeat(22)
  const posts = Array.from({ length: 10 }, (_, i) => ({
    address,
    txid: String(i).repeat(64),
    caption: 'Страница ' + i,
    message: 'Запись ' + i,
  }))
  posts[7]!.message = 'Слово '.repeat(80) + url + ' в конце'
  await page.addInitScript(() => localStorage.setItem('bastyon_theme', 'dark'))
  await start(page, 390, { ...data, posts })
  const card = page.locator('article').nth(7)
  await card.scrollIntoViewIfNeeded()
  await expect(card.getByRole('link', { name: /example/ })).toHaveCount(0)
  const open = card.getByRole('link', { name: 'Открыть пост' })
  await open.focus()
  const before = await page.evaluate(() => window.scrollY)
  expect(before).toBeGreaterThan(0)
  await open.press('Enter')
  const modal = page.getByRole('dialog')
  await expect(modal.getByRole('link', { name: url })).toHaveAttribute('href', url)
  await expect(modal.getByText(/в конце/)).toBeVisible()
  await expect(modal.getByRole('link', { name: 'Открыть отдельной страницей' })).toHaveAttribute(
    'href',
    '#/post/' + '7'.repeat(64)
  )
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await expect(open).toBeFocused()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before)
})

test('Без сети показывается сохраненная лента, при изменении фильтров она не подменяет новую', async ({
  page,
}) => {
  await start(page, 390)
  await expect(page.getByText('Как свет меняет город')).toBeVisible()
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const open = indexedDB.open('BastyonDB')
            open.onsuccess = () => resolve(open.result)
            open.onerror = () => reject(open.error)
          })
          const request = db.transaction('settings').objectStore('settings').getAllKeys()
          return new Promise<boolean>((resolve, reject) => {
            request.onsuccess = () => {
              db.close()
              resolve(
                request.result.some(
                  (key) => String(key).startsWith('feed-snapshot:') && key !== 'feed-snapshot:index'
                )
              )
            }
            request.onerror = () => reject(request.error)
          })
        }),
      { timeout: 12000 }
    )
    .toBe(true)
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
  )
  await page.reload()
  await expect(page.getByTestId('feed-saved-note')).toBeVisible({ timeout: 12000 })
  await expect(page.getByText('Как свет меняет город')).toBeVisible()
  await page.getByRole('main').getByRole('button', { name: '#город' }).click()
  await expect(page.getByTestId('feed-saved-note')).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('alert')).toBeVisible()
  await expect(page.getByText('Как свет меняет город')).toHaveCount(0)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { value: true })
    window.dispatchEvent(new Event('online'))
  })
  await expect(page.getByText('Как свет меняет город')).toBeVisible({ timeout: 10000 })
})

test('Пустая лента и повторное обновление', async ({ page }) => {
  const posts: MockNodeData['posts'] = []
  await start(page, 1440, { ...data, posts })
  const main = page.getByRole('main')
  await expect(main.getByText('На этом языке постов нет')).toBeVisible({ timeout: 15000 })
  posts.push(data.posts[0]!)
  await main.getByRole('button', { name: 'Обновить ленту' }).click()
  await expect(main.getByText('Как свет меняет город')).toBeVisible()
})

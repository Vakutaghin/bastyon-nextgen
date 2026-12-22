import { expect, type Page } from '@playwright/test'
import { useMockNode } from './mock-node'
import { ALICE, ME } from './mock-album'
import { patchStore } from './orbit-store'
const now = Date.now()
const direct = (id: string, name: string, text: string, minutes: number, unreadCount = 0) => ({
  id: '!' + id + ':test',
  partner: { id: '@' + id + ':test', name },
  unreadCount,
  lastMessage: {
    id: '$' + id,
    chatId: '!' + id + ':test',
    text,
    senderId: '@' + id + ':test',
    timestamp: now - minutes * 60000,
    type: 'text',
    status: 'sent',
  },
})
const invite = {
  id: '!invite:test',
  partner: { id: '@studio:test', name: 'Студия Север' },
  unreadCount: 1,
  createdAt: now - 2 * 60000,
  invite: { by: '@studio:test' },
}
const dialogs = [
  invite,
  direct('pilot', 'Пилот', 'Положил фотографии в альбом', 8, 3),
  {
    ...direct('travel', 'Клуб путешествий', 'Встречаемся на набережной', 19, 2),
    group: { memberCount: 35, previewIds: [] },
    muted: true,
  },
  { ...direct('design', 'Мастерская', 'Новая версия макета готова', 41), pinned: 0 },
  direct('notes', 'Записки о природе', 'Голосовое сообщение', 87),
  direct('night', 'Ночное небо', 'Когда следующий выезд?', 95),
  direct('west', 'Западный ветер', 'Спасибо за маршрут!', 132),
]
const win = (page: Page) => page.getByTestId('orbit-messenger')
const list = (page: Page) => page.getByTestId('chat-list-scroll')
const chip = (page: Page, id: string) => win(page).locator('[data-filter="' + id + '"]')
const rows = (page: Page) => list(page).getByTestId('chat-row')
async function start(page: Page, width = 1440, loading = false) {
  await page.setViewportSize({ width, height: 844 })
  await useMockNode(page, { profiles: [ALICE, ME], posts: [], comments: [] })
  if (process.env.E2E_ORBIT_CLIENT === '1')
    await page.addInitScript(() => localStorage.setItem('bastyon_design', 'orbit'))
  await page.goto(process.env.E2E_ORBIT_CLIENT === '1' ? '/' : '/src/designs/orbit/feed.html#/')
  await expect(page.getByRole('main')).toBeVisible({ timeout: 30000 })
  await expect(page.getByTestId('chat-launcher')).toHaveCount(0)
  await patchStore(page, 'auth', {
    address: ALICE.address,
    isAuthenticated: true,
    authState: 'authenticated',
    userProfile: ALICE,
  })
  await patchStore(page, 'messenger-ui', {
    dialogsLoadedOnce: !loading,
    dialogs: loading ? [] : dialogs,
    syncState: loading ? 'STOPPED' : 'SYNCING',
  })
  if (width > 768) await page.getByTestId('chat-launcher').click()
  else await page.getByRole('button', { name: /^Чаты/ }).last().click()
  await expect(win(page)).toBeVisible({ timeout: 15000 })
}

export { direct, now, dialogs, win, list, chip, rows, start }

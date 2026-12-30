import { test, expect } from '@playwright/test'
import { ME } from './support/mock-album'
import { patchStore } from './support/orbit-store'

test.use({ locale: 'ru-RU' })
import { direct, now, dialogs, win, list, chip, rows, start } from './support/orbit-messenger'
test('Виджет и полный экран сохраняют фильтры. Приглашение без автоматического вступления', async ({
  page,
}) => {
  await start(page)
  await expect(rows(page).first()).toContainText('Мастерская')
  await expect(chip(page, 'invites')).toContainText('1')
  await chip(page, 'groups').click()
  await expect(rows(page)).toHaveCount(1)
  await expect(chip(page, 'direct')).toContainText('2')
  await chip(page, 'direct').click()
  await expect(rows(page)).toHaveCount(dialogs.length)
  await chip(page, 'invites').click()
  await expect(rows(page)).toHaveCount(1)
  const stamp = rows(page).first().locator('time')
  await expect(stamp).toHaveText(/\d{2}\.\d{2}\.\d{4},?\s+\d{2}:\d{2}/)
  const invitedAt = await stamp.innerText()
  await win(page).getByRole('button', { name: 'Полноэкранный режим' }).click()
  await expect(win(page)).toHaveAttribute('role', 'dialog')
  await expect(chip(page, 'invites')).toHaveAttribute('aria-pressed', 'true')
  await rows(page).first().getByRole('button').first().click()
  await expect(page.getByTestId('invite-accept')).toBeEnabled()
  await expect(page.getByTestId('chat-invite')).toContainText(invitedAt)
  await win(page).getByRole('button', { name: 'Свернуть' }).click()
  await expect(list(page)).not.toBeVisible()
  await page.keyboard.press('Escape')
  await expect(list(page)).toBeVisible()
  await expect(chip(page, 'invites')).toContainText('1')
  await page.keyboard.press('Escape')
  await expect(win(page)).toHaveCount(0)
  await expect(page.getByTestId('chat-launcher')).toHaveText('2')
})
test('Упоминание в тихой группе рядом со счетчиком и без него', async ({ page }) => {
  await start(page, 320)
  const group = dialogs.find((d) => 'group' in d)!
  const show = (unreadCount: number) =>
    patchStore(page, 'messenger-ui', {
      dialogs: [{ ...group, unreadCount, unreadMentionId: '$earlier', hasUnread: true }],
    })
  await show(123)
  const badge = rows(page).getByTestId('chat-unread')
  await expect(rows(page).getByTestId('chat-mention')).toHaveAccessibleName('Вас упомянули')
  await expect(badge).toContainText('99+')
  expect(await badge.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await show(0)
  await expect(badge).toHaveText('@')
  await chip(page, 'unread').click()
  await expect(rows(page)).toHaveCount(1)
  const history = Array.from({ length: 120 }, (_, i) => ({
    ...direct('travel', 'Клуб', 'Сообщение ' + i, 120 - i).lastMessage,
    id: i === 5 ? '$earlier' : '$message' + i,
  }))
  await patchStore(page, 'messenger-chat', { messages: { [group.id]: history } })
  await rows(page).getByTestId('chat-mention').click()
  const target = page.locator('[data-event="$earlier"]')
  await expect(target).toHaveAttribute('data-highlight', 'true')
  await expect(target).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(win(page)).toContainText('Нет непрочитанных сообщений или новых постов')
})

test('Непрочитанные включают тихие группы без приглашений и сохраняются в полном окне', async ({
  page,
}) => {
  await start(page)
  const unread = chip(page, 'unread')
  await expect(unread).toContainText('2')
  await unread.click()
  await expect(rows(page)).toHaveCount(2)
  await expect(rows(page).first()).toContainText('Пилот')
  await expect(rows(page).last()).toContainText('Клуб путешествий')
  await win(page).getByRole('button', { name: 'Полноэкранный режим' }).click()
  await expect(unread).toHaveAttribute('aria-pressed', 'true')
  await chip(page, 'direct').click()
  await expect(unread).toHaveAttribute('aria-pressed', 'false')
  await expect(rows(page)).toHaveCount(dialogs.length - 1)
})

test('Только упоминания через меню группы и возврат всех уведомлений в настройках', async ({
  page,
}) => {
  // При горячей перезагрузке Vite добавляет версию к URL модуля.
  let serviceUrl = ''
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/src/features/messenger/services/matrix-service.ts')
      serviceUrl = request.url()
  })
  await start(page, 390)
  await page.evaluate(async (url) => {
    const { matrixService } = await import(url)
    matrixService.setRoomNotifications = async () => {}
  }, serviceUrl)
  const club = rows(page).filter({ hasText: 'Клуб путешествий' })
  const menu = club.getByRole('button', { name: 'Действия с чатом' })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Только упоминания' }).click()
  await expect(club.getByLabel('Только упоминания')).toBeVisible()
  await expect(club.getByTestId('chat-unread')).toHaveClass(/muted/)
  await menu.click()
  await expect(page.getByRole('menuitem', { name: 'Все сообщения' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'О группе' }).click()
  const mode = page.getByTestId('group-mentions')
  await expect(mode).toHaveAttribute('aria-pressed', 'true')
  await mode.click()
  await expect(mode).toHaveAttribute('aria-pressed', 'false')
  await expect(club.getByTestId('chat-unread')).not.toHaveClass(/muted/)
})

test('Поиск по чатам, людям и сообщениям. При смене аккаунта окно закрывается', async ({
  page,
}) => {
  await start(page, 390)
  const search = page.getByTestId('chat-search-input')
  await search.fill('пил')
  await expect(page.getByTestId('chat-search-results')).toContainText('Пилот')
  await search.fill('фото')
  await expect(page.getByTestId('chat-search-message').locator('mark')).toHaveText('фото')
  await patchStore(page, 'messenger-chat', {
    messages: { '!night:test': [dialogs.find((d) => d.id === '!night:test')!.lastMessage] },
  })
  await search.fill('следующ')
  await search.press('Enter')
  await expect(win(page)).toContainText('Ночное небо')
  await expect(page.locator('[data-highlight=true]')).toContainText('Когда следующий выезд?')
  await page.keyboard.press('Escape')
  await expect(search).toHaveValue('следующ')
  await search.fill('tester')
  await expect(page.getByTestId('chat-search-person')).toHaveCount(1)
  await expect(page.getByTestId('chat-search-person')).toContainText(ME.name)
  await patchStore(page, 'auth', { address: ME.address, userProfile: ME, accountEpoch: 2 })
  await expect(win(page)).toHaveCount(0)
  await expect(search).toHaveCount(0)
})
test('Приглашение отозвано или потеряна связь. Повтор и удаление только по явному выбору', async ({
  page,
}) => {
  await start(page, 320)
  await page.evaluate(() => {
    const app = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
      }
    }
    const stores = app.__vue_app__.config.globalProperties.$pinia._s
    const messenger = stores.get('messenger')!
    let tries = 0
    messenger.acceptInvite = async () => {
      throw { httpStatus: ++tries === 1 ? 503 : 403 }
    }
    messenger.declineInvite = async (id: string) => {
      const ui = stores.get('messenger-ui')!
      ui.dialogs = (ui.dialogs as { id: string }[]).filter((d) => d.id !== id)
    }
  })
  await chip(page, 'invites').click()
  await rows(page).first().getByRole('button').first().click()
  const card = page.getByTestId('chat-invite')
  await card.getByTestId('invite-accept').click()
  await expect(card.getByRole('alert')).toContainText('Проверьте связь')
  await card.getByTestId('invite-accept').click()
  await expect(card.getByTestId('invite-accept')).toHaveCount(0)
  await card.getByRole('button', { name: 'Убрать из списка' }).click()
  await expect(list(page)).toContainText('Нет ожидающих приглашений')
  expect(await win(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})
test('Скрытые чаты и каналы. Возврат в список после переключения вида', async ({ page }) => {
  await start(page, 820)
  const key = ME.address
  // Профиль автора канала появился до запуска клиента Matrix.
  // Отложенная перезагрузка не должна затереть уже видимые беседы.
  await page.clock.install()
  await patchStore(page, 'messenger-profile-cache', { userProfiles: { [key]: ME } })
  await page.clock.fastForward(1000)
  await expect(rows(page)).toHaveCount(dialogs.length)
  await patchStore(page, 'messenger-channels', {
    doc: { v: 1, items: { [key]: { on: true, t: now, seen: now - 5000 } } },
    summaries: {
      [key]: {
        name: 'Дневник',
        recent: [now],
        checkedAt: now,
        last: { kind: 'text', text: 'Майский выпуск', time: now },
      },
    },
  })
  await chip(page, 'unread').click()
  await expect(chip(page, 'unread')).toContainText('3')
  await expect(rows(page)).toHaveCount(3)
  await expect(rows(page).first()).toContainText('Майский выпуск')
  await chip(page, 'channels').click()
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page)).toContainText('Майский выпуск')
  await chip(page, 'all').click()
  const pilot = rows(page).filter({ hasText: 'Пилот' })
  await pilot.getByRole('button', { name: 'Действия с чатом' }).click()
  await expect(page.getByRole('menuitem', { name: 'Блокировка собеседника' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Убрать в скрытые' }).click()
  await expect(pilot).toHaveCount(0)
  await chip(page, 'unread').click()
  await expect(chip(page, 'unread')).toContainText('2')
  await expect(pilot).toHaveCount(0)
  await win(page)
    .getByRole('button', { name: /Скрыт фильтром/ })
    .click()
  await page.getByRole('menuitemradio', { name: 'Только скрытые' }).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(chip(page, 'unread')).toContainText('1')
  await pilot.getByRole('button', { name: 'Действия с чатом' }).click()
  await page.getByRole('menuitem', { name: 'Вернуть из скрытых' }).click()
  await expect(pilot).toHaveCount(0)
  await win(page).getByRole('button', { name: 'Показать все чаты' }).click()
  await expect(pilot).toHaveCount(1)
})
test('Загрузка, пустой результат, переподключение и возврат списка', async ({ page }) => {
  await start(page, 1024, true)
  await expect(page.getByTestId('chats-loading')).toBeVisible()
  await patchStore(page, 'messenger-ui', { dialogsLoadedOnce: true, syncState: 'SYNCING' })
  await expect(list(page)).toContainText('Чатов пока нет')
  await patchStore(page, 'messenger-ui', { syncState: 'RECONNECTING', dialogs })
  await expect(win(page)).toContainText('переподключаюсь')
  await expect(rows(page)).toHaveCount(dialogs.length)
  await patchStore(page, 'messenger-ui', { syncState: 'SYNCING' })
  await expect(win(page)).not.toContainText('переподключаюсь')
})

test('Блокировка в чатах и отмена сохраняют диалог и другие блокировки', async ({ page }) => {
  // Vite добавляет версию к URL. Берем именно тот экземпляр, которым пользуется окно.
  const moduleRequest = page.waitForRequest(
    (r) => new URL(r.url()).pathname === '/src/features/messenger/services/matrix-service.ts'
  )
  await start(page)
  const moduleUrl = (await moduleRequest).url()
  // Полная подмена Matrix в браузере. Участник с другого сервера не может
  // подставить свой идентификатор для публичной блокировки в блокчейне.
  await page.evaluate(async (path) => {
    const { matrixService } = await import(path)
    let ignored = ['@other:test']
    const client = {
      getUserId: () => '@owner:local',
      getRoom: (id: string) =>
        id === '!pilot:test'
          ? {
              getJoinedMembers: () => [{ userId: '@owner:local' }, { userId: '@pilot:test' }],
            }
          : null,
      getIgnoredUsers: () => ignored,
      setIgnoredUsers: async (users: string[]) => {
        ignored = users
      },
    }
    matrixService.getClient = () => client
  }, moduleUrl)
  const pilot = rows(page).filter({ hasText: 'Пилот' })
  for (const undo of [false, true]) {
    await pilot.getByRole('button', { name: 'Действия с чатом' }).click()
    await page.getByRole('menuitem', { name: 'Блокировка собеседника' }).click()
    const dialog = page.getByRole('dialog', { name: 'Блокировка собеседника' })
    await expect(dialog.getByRole('radio')).toHaveCount(1)
    if (!undo) await expect(dialog.getByRole('checkbox')).not.toBeChecked()
    await dialog.getByRole('button', { name: undo ? /Разблокировать/ : /Заблокировать/ }).click()
    await expect(dialog).toHaveCount(0)
    await expect(pilot).toBeVisible()
    const ignored = await page.evaluate(async (path) => {
      return (await import(path)).matrixService.getClient().getIgnoredUsers()
    }, moduleUrl)
    expect(ignored).toEqual(undo ? ['@other:test'] : ['@other:test', '@pilot:test'])
  }
})

test('Смена приглашения во время ответа не переносит ошибку на новую комнату', async ({ page }) => {
  await start(page)
  await page.evaluate(() => {
    const app = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
      }
    }
    const stores = app.__vue_app__.config.globalProperties.$pinia._s
    const messenger = stores.get('messenger')!
    const ui = stores.get('messenger-ui')!
    messenger.acceptInvite = async (id: string) => {
      const items = ui.dialogs as { id: string }[]
      if (id === '!invite:test') {
        ui.dialogs = items.map((d) => (d.id === id ? { ...d, id: '!replacement:test' } : d))
        throw { httpStatus: 403 }
      }
      ui.dialogs = items.map((d) => (d.id === id ? { ...d, invite: undefined, unreadCount: 0 } : d))
    }
  })
  await chip(page, 'invites').click()
  for (let n = 0; n < 2; n++) {
    await expect(rows(page)).toHaveCount(1)
    await rows(page).first().getByRole('button').first().click()
    await page.getByTestId('invite-accept').click()
    await expect(page.getByTestId('chat-invite')).toHaveCount(0)
  }
  await expect(list(page)).toContainText('Нет ожидающих приглашений')
  await chip(page, 'all').click()
  await expect(rows(page).filter({ hasText: 'Студия Север' })).toHaveCount(1)
  await expect(
    rows(page).filter({ hasText: 'Студия Север' }).getByTestId('chat-unread')
  ).toHaveCount(0)
})

test('Список помнит прокрутку после поиска и закрытия виджета', async ({ page }) => {
  await start(page)
  const items = Array.from({ length: 35 }, (_, i) =>
    direct('dialog' + i, 'Собеседник ' + i, 'Встреча', i + 100)
  )
  await patchStore(page, 'messenger-ui', { dialogs: items })
  await expect(rows(page)).toHaveCount(items.length)
  const scroll = () => list(page).evaluate((el) => el.scrollTop)
  await list(page).evaluate((el) => {
    el.scrollTop = 550
  })
  await expect.poll(scroll).toBe(550)
  const input = page.getByTestId('chat-search-input')
  await input.fill('собеседник 23')
  await expect(page.getByTestId('chat-search-results')).toContainText('Собеседник 23')
  await input.press('Escape')
  await expect.poll(scroll).toBe(550)
  await win(page).getByRole('button', { name: 'Закрыть', exact: true }).click()
  await page.getByTestId('chat-launcher').click()
  await expect.poll(scroll).toBe(550)
})

test('Длительный сбой показывает детали и повтор без потери кеша', async ({ page }) => {
  await start(page, 390)
  await page.clock.install()
  await page.evaluate(() => {
    const app = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } }
      }
    }
    const stores = app.__vue_app__.config.globalProperties.$pinia._s
    const messenger = stores.get('messenger')!
    const ui = stores.get('messenger-ui')!
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (value: string) => sessionStorage.setItem('copy', value) },
    })
    ui.syncErrorDetail = 'sync HTTP 502 | Bastyon 0.1.0 web | 2026-01-01T12:00:00.000Z'
    ui.syncError = 'Сервер недоступен'
    messenger.retrySync = () => {
      ui.syncError = null
    }
  })
  const banner = page.getByTestId('sync-error')
  await expect(banner).toHaveCount(0)
  await page.clock.fastForward(13000)
  await expect(banner).toContainText('HTTP 502')
  await banner.getByRole('button', { name: 'Скопировать для поддержки' }).click()
  expect(await page.evaluate(() => sessionStorage.getItem('copy'))).toBe(
    'sync HTTP 502 | Bastyon 0.1.0 web | 2026-01-01T12:00:00.000Z'
  )
  await expect(rows(page)).toHaveCount(dialogs.length)
  await banner.getByRole('button', { name: 'Повторить' }).click()
  await expect(banner).toHaveCount(0)
  await expect(rows(page)).toHaveCount(dialogs.length)
})

test('F1 и подсказка в приглашении сохраняют состояние чата', async ({ page }) => {
  await start(page)
  const help = page.getByRole('dialog', { name: 'Справка', exact: true })
  await page.keyboard.press('F1')
  await expect(help.getByRole('heading', { name: 'Чаты', exact: true })).toBeVisible({
    timeout: 20000,
  })
  await page.keyboard.press('Escape')
  await chip(page, 'invites').click()
  await win(page).getByRole('button', { name: 'Полноэкранный режим' }).click()
  await rows(page).first().getByRole('button').first().click()
  await page.getByTestId('chat-invite').locator('[data-help-link]').click()
  await expect(help.locator('[data-help-key="invites"]')).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('invite-accept')).toBeEnabled()
  await expect(win(page)).toHaveAttribute('role', 'dialog')
})

test('Галочки своих сообщений компактны в списке и в переписке', async ({ page }) => {
  await start(page, 390)
  const room = direct('pilot', 'Пилот', 'Спасибо за фотографии!', 2)
  const read = { ...room.lastMessage, senderId: 'me', status: 'read' }
  const sent = { ...read, id: '$sent', status: 'sent', timestamp: now, text: 'До встречи!' }
  await patchStore(page, 'messenger-ui', { dialogs: [{ ...room, lastMessage: read }] })
  await patchStore(page, 'messenger-chat', { messages: { [room.id]: [read, sent] } })
  const row = rows(page).first()
  const checks = row.getByRole('img', { name: 'Прочитано' })
  await expect(checks.locator('svg')).toBeVisible()
  expect(
    await checks.evaluate(
      (el) => el.getBoundingClientRect().width / parseFloat(getComputedStyle(el).fontSize)
    )
  ).toBeLessThan(1.3)
  await row.getByRole('button').first().click()
  await expect(page.locator('[data-event="$pilot"] [data-seen="true"] svg')).toBeVisible()
  await expect(page.locator('[data-event="$sent"] [data-seen="false"] svg')).toBeVisible()
})

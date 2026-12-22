import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { h, dialog, matrixId } from './messenger-store-fixture'
import { findExistingRoomByAddress } from '../room-helpers'
import { useTorStore } from '@/stores/tor-store'
import { useMessengerStore } from './messenger-store'
import { SYNC_ERROR_GRACE_MS, useMessengerUiStore } from './messenger-ui-store'
import { useMessengerChannelsStore } from './messenger-channels-store'
import { useMessengerScreenStore } from './messenger-screen-store'

describe('messenger-store: «Начать чат» сразу после запуска', () => {
  it('ждёт ответа сервера и открывает существующий чат, а не карточку собеседника', async () => {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    // Как настоящий клиент: кэш ('PREPARED') ещё не знает о приглашении,
    // знает первый ответ сервера ('SYNCING').
    vi.mocked(findExistingRoomByAddress).mockImplementation(async () =>
      ui.syncState === 'SYNCING' ? '!bob:host' : null
    )
    const opening = store.openInviteWithAddress('PBob')
    await vi.waitFor(() => expect(h.matrix.login).toHaveBeenCalled())
    ui.syncState = 'PREPARED'
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(ui.inviteViewActive).toBe(false)
    expect(ui.activeChatId).toBeNull()

    ui.syncState = 'SYNCING'
    await opening
    expect(ui.activeChatId).toBe('!bob:host')
    expect(ui.inviteViewActive).toBe(false)
  })

  it('закрытие окна отменяет отложенный переход после синхронизации', async () => {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    vi.mocked(findExistingRoomByAddress).mockResolvedValue('!bob:host')
    const opening = store.openInviteWithAddress('PBob')
    await vi.waitFor(() => expect(h.matrix.login).toHaveBeenCalled())
    store.closeFullScreen()
    ui.syncState = 'SYNCING'
    await opening
    expect(ui.activeChatId).toBeNull()
    expect(h.chat.loadMessages).not.toHaveBeenCalled()
  })

  it('пока сервер уточняет порядок приглашений, пользователь выбрал другой чат', async () => {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    ui.syncState = 'SYNCING'
    let finish!: (roomId: string) => void
    vi.mocked(findExistingRoomByAddress).mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve))
    )
    const opening = store.openInviteWithAddress('PBob')
    await vi.waitFor(() => expect(finish).toBeDefined())
    ui.switchToChat('!other:host')
    finish('!bob:host')
    await opening
    expect(ui.activeChatId).toBe('!other:host')
    expect(h.chat.loadMessages).not.toHaveBeenCalled()
  })

  it('выбор приглашения до готовности профиля отменяет переход', async () => {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    vi.mocked(findExistingRoomByAddress).mockResolvedValue('!bob:host')
    const opening = store.openInviteWithAddress('PBob')
    await vi.waitFor(() => expect(h.matrix.login).toHaveBeenCalled())
    store.clearInviteTarget()
    ui.syncState = 'SYNCING'
    await opening
    expect(ui.isOpen).toBe(true)
    expect(ui.activeChatId).toBeNull()
    expect(h.chat.loadMessages).not.toHaveBeenCalled()
  })

  it('без связи ждать нечего — открывается то, что известно', async () => {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    vi.mocked(findExistingRoomByAddress).mockResolvedValue('!bob:host')
    const opening = store.openInviteWithAddress('PBob')
    await vi.waitFor(() => expect(h.matrix.login).toHaveBeenCalled())
    ui.syncState = 'RECONNECTING'
    await opening
    expect(ui.activeChatId).toBe('!bob:host')
  })

  it('синка нет 15 секунд — карточка собеседника, чтобы начать чат', async () => {
    vi.useFakeTimers()
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    vi.mocked(findExistingRoomByAddress).mockResolvedValue(null)
    const opening = store.openInviteWithAddress('PBob')
    await vi.advanceTimersByTimeAsync(15_000)
    await opening
    expect(ui.inviteViewActive).toBe(true)
  })

  it('вход в Matrix не удался — ждать нечего, сразу карточка', async () => {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    h.matrix.login.mockImplementationOnce(async () => false)
    vi.mocked(findExistingRoomByAddress).mockResolvedValue(null)
    await store.openInviteWithAddress('PBob')
    expect(h.matrix.login).toHaveBeenCalledOnce()
    expect(ui.inviteViewActive).toBe(true)
  })
})

describe('messenger-store: первое сообщение новому собеседнику', () => {
  const KEYS = Array.from({ length: 12 }, (_, i) => `key${i}`).join(',')

  beforeEach(() => {
    h.profiles.userProfiles = { PBob: { name: 'Bob', k: KEYS } }
    vi.mocked(findExistingRoomByAddress).mockResolvedValue(null)
  })

  function startInvite() {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    ui.syncState = 'SYNCING'
    ui.showInvite('PBob')
    return { store, ui }
  }

  it('сообщение уходит, когда собеседник уже в комнате', async () => {
    const { store, ui } = startInvite()
    await expect(store.sendToNewChat('Привет')).resolves.toBe(true)
    expect(h.matrix.createDirectRoom).toHaveBeenCalledWith(
      `@${Buffer.from('PBob').toString('hex')}:matrix.pocketnet.app`
    )
    expect(h.service.waitForMember).toHaveBeenCalledWith(
      expect.any(Function),
      `@${Buffer.from('PBob').toString('hex')}:matrix.pocketnet.app`
    )
    expect(h.chat.sendMessage).toHaveBeenCalledWith('!new:host', 'Привет')
    expect(ui.activeChatId).toBe('!new:host')
  })

  it('пока ждали собеседника, выбрали другой чат - переход и отправка отменены', async () => {
    const { store, ui } = startInvite()
    h.service.waitForMember.mockImplementationOnce(async () => {
      ui.switchToChat('!another:host')
      return true
    })
    await expect(store.sendToNewChat('Привет')).resolves.toBe(false)
    expect(ui.activeChatId).toBe('!another:host')
    expect(h.chat.sendMessage).not.toHaveBeenCalled()
  })

  it('сбой входа не создает чат и не очищает ввод', async () => {
    const { store, ui } = startInvite()
    h.matrix.login.mockResolvedValueOnce(false)
    await expect(store.sendToNewChat('Привет')).resolves.toBe(false)
    expect(h.matrix.login).toHaveBeenCalledOnce()
    expect(h.matrix.createDirectRoom).not.toHaveBeenCalled()
    expect(h.chat.sendMessage).not.toHaveBeenCalled()
    expect(ui.inviteViewActive).toBe(true)
    store.logout()
  })

  it('нельзя отправить первый текст из другой сессии', async () => {
    const { store } = startInvite()
    h.service.waitForMember.mockImplementationOnce(async () => {
      store.logout()
      return true
    })
    await expect(store.sendToNewChat('Привет')).resolves.toBe(false)
    expect(h.chat.sendMessage).not.toHaveBeenCalled()
  })

  it('сервер отказал во вступлении: показываем причину и оставляем ввод открытым', async () => {
    const { store, ui } = startInvite()
    h.matrix.createDirectRoom.mockRejectedValueOnce({ errcode: 'M_FORBIDDEN' })
    await expect(store.sendToNewChat('Привет')).resolves.toBe(false)
    expect(ui.inviteViewActive).toBe(true)
    expect(h.chat.sendMessage).not.toHaveBeenCalled()
    expect(h.toast.error).toHaveBeenCalledWith({ message: 'messenger.chatAccessDenied' })
  })

  it('собеседник так и не появился в комнате — не отправляем: ключ был бы только для себя', async () => {
    h.service.waitForMember.mockResolvedValueOnce(false)
    const { store } = startInvite()
    await expect(store.sendToNewChat('Привет')).resolves.toBe(false)
    expect(h.chat.sendMessage).not.toHaveBeenCalled()
    expect(h.toast.error).toHaveBeenCalledWith({ message: 'messenger.chatNotReady' })
  })
})

describe('messenger-store: закрыть полноэкранный мессенджер', () => {
  it('закрывается целиком — с чатом и приглашением', () => {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    ui.isFullScreen = true
    ui.activeChatId = '!bob:host'
    ui.lastTargetAddress = 'PBob'
    store.closeFullScreen()
    expect(ui.isFullScreen).toBe(false)
    expect(ui.activeChatId).toBeNull()
    expect(ui.lastTargetAddress).toBeNull()
    expect(ui.inviteViewActive).toBe(false)
  })
})

describe('messenger-store: каналы', () => {
  const AUTHOR = 'PXXwfNRT7hD6UYeQQMBXSoLsJH4xDdGc4D'

  it('канал открывается без Matrix: ни истории, ни отметок прочтения', async () => {
    const store = useMessengerStore()
    await store.openChat(`channel:${AUTHOR}`)
    expect(store.activeChatId).toBe(`channel:${AUTHOR}`)
    expect(h.chat.loadMessages).not.toHaveBeenCalled()
    expect(h.matrix.getRoom).not.toHaveBeenCalled()
  })

  it('«Открыть в мессенджере» из профиля — мессенджер открыт на канале', async () => {
    const store = useMessengerStore()
    await store.openChannel(AUTHOR)
    expect(store.isOpen).toBe(true)
    expect(store.activeChatId).toBe(`channel:${AUTHOR}`)
  })

  it('канал виден сразу, а пока переписки не пришли — строка загрузки над ним', async () => {
    h.matrix.login.mockImplementationOnce(() => new Promise(() => {}))
    const store = useMessengerStore()
    void store.initMatrix()
    const channels = useMessengerChannelsStore()
    channels.attach('PAlice')
    channels.setChannel(AUTHOR, true)

    // Список не пуст — общей загрузки нет, но переписки ещё грузятся.
    expect(store.isDialogsLoading).toBe(false)
    expect(store.isChatsLoading).toBe(true)

    // Сбой синка показывает баннер, загрузка не висит рядом с ним.
    vi.useFakeTimers()
    useMessengerUiStore().syncError = 'нет связи'
    await vi.advanceTimersByTimeAsync(SYNC_ERROR_GRACE_MS)
    expect(store.isChatsLoading).toBe(false)
    vi.useRealTimers()
  })

  it('после первого синка список каналов — с сервера; выход из аккаунта его убирает', async () => {
    h.matrix.getAccountData.mockReturnValue({ v: 1, items: { [AUTHOR]: { on: true, t: 1 } } })
    const store = useMessengerStore()
    await store.initMatrix()
    useMessengerUiStore().syncState = 'PREPARED'
    await nextTick()
    expect(useMessengerChannelsStore().addresses).toEqual([AUTHOR])
    store.logout()
    expect(useMessengerChannelsStore().addresses).toEqual([])
  })
})

describe('messenger-store: ответ на приглашение', () => {
  const roomId = '!room:host'
  const invite = { getMyMembership: () => 'invite' }

  it('приглашение из кеша после сбоя входа ждет ответа сервера и принимается без перезапуска', async () => {
    vi.useFakeTimers()
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    h.matrix.login.mockResolvedValueOnce(false)
    await store.initMatrix()
    expect(ui.syncState).toBe('ERROR')
    h.matrix.getRoom.mockReturnValueOnce(invite)
    const accepting = store.acceptInvite(roomId)
    await vi.advanceTimersByTimeAsync(0)
    expect(h.matrix.login).toHaveBeenCalledTimes(2)
    ui.syncState = 'PREPARED'
    await nextTick()
    expect(h.matrix.acceptInvite).not.toHaveBeenCalled()
    ui.syncState = 'SYNCING'
    await accepting
    expect(h.matrix.acceptInvite).toHaveBeenCalledWith(roomId)
    await vi.advanceTimersByTimeAsync(6_000)
    expect(h.matrix.login).toHaveBeenCalledTimes(2)
  })

  it('после сбоя запуска синка новый вход не использует сломанный клиент', async () => {
    const store = useMessengerStore()
    const login = h.matrix.login.getMockImplementation()!
    h.matrix.login.mockImplementationOnce(async () => {
      await login()
      return false
    })
    await store.initMatrix()
    expect(h.matrix.client).toBeNull()
    const accepting = store.acceptInvite(roomId)
    h.matrix.getRoom.mockReturnValueOnce(invite)
    useMessengerUiStore().syncState = 'SYNCING'
    await accepting
    expect(h.matrix.login).toHaveBeenCalledTimes(2)
    expect(h.matrix.acceptInvite).toHaveBeenCalledWith(roomId)
  })

  it('повторный вход уже идет, ждем его даже при старой ошибке', async () => {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    ui.syncState = 'ERROR'
    let finish!: () => void
    const login = h.matrix.login.getMockImplementation()!
    h.matrix.login.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (finish = resolve))
      return login()
    })
    const entering = store.initMatrix()
    const accepting = store.acceptInvite(roomId)
    await nextTick()
    expect(h.matrix.login).toHaveBeenCalledTimes(1)
    finish()
    await entering
    h.matrix.getRoom.mockReturnValueOnce(invite)
    ui.syncState = 'SYNCING'
    await accepting
    expect(h.matrix.acceptInvite).toHaveBeenCalledTimes(1)
  })

  it.each([21_000, 80_000])(
    'медленный повторный вход (%i мс) не расходует время ожидания синка приглашения',
    async (delay) => {
      if (delay === 80_000) {
        const tor = useTorStore()
        tor.available = tor.enabled = true
        tor.status = 'bootstrapping'
      }
      vi.useFakeTimers()
      const store = useMessengerStore()
      h.matrix.login.mockResolvedValueOnce(false)
      await store.initMatrix()
      const login = h.matrix.login.getMockImplementation()!
      h.matrix.login.mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, delay))
        return login()
      })
      const result = store.acceptInvite(roomId).then(
        () => 'joined',
        () => 'failed'
      )
      await vi.advanceTimersByTimeAsync(delay)
      useMessengerUiStore().syncState = 'PREPARED'
      await vi.advanceTimersByTimeAsync(9_000)
      expect(h.matrix.acceptInvite).not.toHaveBeenCalled()
      h.matrix.getRoom.mockReturnValue(invite)
      useMessengerUiStore().syncState = 'SYNCING'
      const outcome = await result
      h.matrix.getRoom.mockReturnValue(null)
      expect(outcome).toBe('joined')
      expect(h.matrix.login).toHaveBeenCalledTimes(2)
      expect(h.matrix.acceptInvite).toHaveBeenCalledExactlyOnceWith(roomId)
    }
  )

  it('если вход снова не удался, не вызываем join и оставляем возможность повтора', async () => {
    const store = useMessengerStore()
    h.matrix.login.mockResolvedValueOnce(false)
    await expect(store.acceptInvite(roomId)).rejects.toThrow('Invite sync unavailable')
    expect(h.matrix.acceptInvite).not.toHaveBeenCalled()
    store.logout()
  })

  it('после смены аккаунта нельзя принять приглашение предыдущего', async () => {
    const store = useMessengerStore()
    await store.initMatrix()
    const accepting = store.acceptInvite(roomId)
    store.logout()
    await store.initMatrix()
    useMessengerUiStore().syncState = 'SYNCING'
    await accepting
    expect(h.matrix.acceptInvite).not.toHaveBeenCalled()
  })

  it('при восстановлении связи отклоняем только после проверки актуального приглашения', async () => {
    const store = useMessengerStore()
    await store.initMatrix()
    const ui = useMessengerUiStore()
    ui.syncState = 'RECONNECTING'
    const declining = store.declineInvite(roomId)
    await nextTick()
    expect(h.matrix.client?.retryImmediately).toHaveBeenCalledOnce()
    expect(h.matrix.leaveAndForgetRoom).not.toHaveBeenCalled()
    h.matrix.getRoom.mockReturnValueOnce(invite)
    ui.syncState = 'SYNCING'
    await declining
    expect(h.matrix.leaveAndForgetRoom).toHaveBeenCalledWith(roomId)
  })

  it('по истечении времени ожидания синка не вступаем по кешу', async () => {
    vi.useFakeTimers()
    const store = useMessengerStore()
    const accepting = expect(store.acceptInvite(roomId)).rejects.toThrow('Invite sync unavailable')
    await vi.advanceTimersByTimeAsync(15_000)
    await accepting
    expect(h.matrix.acceptInvite).not.toHaveBeenCalled()
  })

  it.each(['join', 'leave'])('после синка статус %s, повторно не вступаем', async (membership) => {
    const store = useMessengerStore()
    await store.initMatrix()
    useMessengerUiStore().syncState = 'SYNCING'
    h.matrix.getRoom.mockReturnValueOnce({ getMyMembership: () => membership })
    await store.acceptInvite(roomId)
    expect(h.matrix.acceptInvite).not.toHaveBeenCalled()
  })

  it('синк не подтвердил вступление: окно может предложить повтор', async () => {
    const store = useMessengerStore()
    useMessengerUiStore().syncState = 'SYNCING'
    h.matrix.getRoom.mockReturnValueOnce(invite)
    h.matrix.acceptInvite.mockResolvedValueOnce(false)
    await expect(store.acceptInvite('!room:host')).rejects.toThrow('Invite sync timed out')
  })

  it('отказ по старому приглашению не выводит из уже принятого чата', async () => {
    const store = useMessengerStore()
    useMessengerUiStore().syncState = 'SYNCING'
    h.matrix.getRoom.mockReturnValueOnce({ getMyMembership: () => 'join' })
    await store.declineInvite('!room:host')
    expect(h.matrix.leaveAndForgetRoom).not.toHaveBeenCalled()
  })

  it('отказ от актуального приглашения покидает комнату', async () => {
    const store = useMessengerStore()
    useMessengerUiStore().syncState = 'SYNCING'
    h.matrix.getRoom.mockReturnValueOnce({ getMyMembership: () => 'invite' })
    await store.declineInvite('!room:host')
    expect(h.matrix.leaveAndForgetRoom).toHaveBeenCalledWith('!room:host')
  })
})

describe('messenger-ui-store: фильтр списка', () => {
  it('помнится на устройстве: после выхода и перезапуска тот же', () => {
    const ui = useMessengerUiStore()
    expect(ui.chatFilter).toEqual([])
    ui.setChatFilter(['channels', 'groups'])
    expect(ui.chatFilter).toEqual(['groups', 'channels'])
    ui.reset()
    expect(ui.chatFilter).toEqual(['groups', 'channels'])
    setActivePinia(createPinia())
    expect(useMessengerUiStore().chatFilter).toEqual(['groups', 'channels'])
  })

  it('виды включаются, как флажки; из «Все» остаётся один, все три или ни одного — «Все»', () => {
    const ui = useMessengerUiStore()
    ui.toggleChatKind('groups')
    expect(ui.chatFilter).toEqual(['groups'])
    ui.toggleChatKind('direct')
    expect(ui.chatFilter).toEqual(['direct', 'groups'])
    ui.toggleChatKind('channels')
    expect(ui.chatFilter).toEqual([])
    ui.toggleChatKind('channels')
    ui.toggleChatKind('channels')
    expect(ui.chatFilter).toEqual([])
    expect(localStorage.getItem('BST_MSG_CHAT_FILTER')).toBe('all')
  })

  it('приглашения открываются отдельно и выбор сохраняется после перезапуска', () => {
    const ui = useMessengerUiStore()
    ui.toggleChatKind('groups')
    ui.setChatFilter(['invites'])
    setActivePinia(createPinia())
    const restored = useMessengerUiStore()
    expect(restored.chatFilter).toEqual(['invites'])
    restored.toggleChatKind('direct')
    expect(restored.chatFilter).toEqual(['direct'])
  })

  it('прежние значения: «Переписки» — личные и группы, «Каналы» и «Группы» — как были', () => {
    localStorage.setItem('BST_MSG_CHAT_FILTER', 'chats')
    expect(useMessengerUiStore().chatFilter).toEqual(['direct', 'groups'])
    setActivePinia(createPinia())
    localStorage.setItem('BST_MSG_CHAT_FILTER', 'channels')
    expect(useMessengerUiStore().chatFilter).toEqual(['channels'])
    setActivePinia(createPinia())
    localStorage.setItem('BST_MSG_CHAT_FILTER', 'groups')
    expect(useMessengerUiStore().chatFilter).toEqual(['groups'])
    setActivePinia(createPinia())
    localStorage.setItem('BST_MSG_CHAT_FILTER', 'junk')
    expect(useMessengerUiStore().chatFilter).toEqual([])
  })
})

describe('messenger-store: сколько чатов с непрочитанным', () => {
  it('чаты, а не сообщения; без звука, прочитанные и спрятанные фильтром не считаются', () => {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    ui.setDialogs([
      { ...dialog('!a:host'), unreadCount: 5 },
      { ...dialog('!b:host'), unreadCount: 1, invite: { by: '@x:host' } },
      { ...dialog('!muted:host'), unreadCount: 3, muted: true },
      { ...dialog('!read:host'), unreadCount: 0 },
      {
        ...dialog('!hidden:host'),
        unreadCount: 2,
        partner: { id: matrixId('PSpamSpamSpam'), name: 's' },
      },
    ])
    expect(store.totalUnreadCount).toBe(3)
    useMessengerScreenStore().setPerson('PSpamSpamSpam', 'hide')
    expect(store.totalUnreadCount).toBe(2)
    // Прочитали — число меняется сразу.
    ui.markDialogRead('!a:host')
    expect(store.totalUnreadCount).toBe(1)
  })
})

describe('messenger-store: закрепление чатов', () => {
  it('закреплённый встаёт выше прежних закреплённых, метка уходит на сервер', async () => {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    ui.setDialogs([dialog('a'), { ...dialog('b'), pinned: 0.5 }])
    await store.setDialogPinned('a', true)
    expect(h.matrix.setRoomPinned).toHaveBeenCalledWith('a', 0.25)
    expect(ui.dialogs.find((d) => d.id === 'a')?.pinned).toBe(0.25)
  })

  it('открепить — метка снимается', async () => {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    ui.setDialogs([{ ...dialog('b'), pinned: 0.5 }])
    await store.setDialogPinned('b', false)
    expect(h.matrix.setRoomPinned).toHaveBeenCalledWith('b', null)
    expect(ui.dialogs[0]?.pinned).toBeUndefined()
  })

  it('сервер не принял — как было, и сказано об этом', async () => {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    ui.setDialogs([dialog('a')])
    h.matrix.setRoomPinned.mockRejectedValueOnce(new Error('500'))
    await store.setDialogPinned('a', true)
    expect(ui.dialogs[0]?.pinned).toBeUndefined()
    expect(h.toast.error).toHaveBeenCalledWith({ message: 'messenger.pinFailed' })
  })

  it('приглашение и уже закреплённый — без запроса', async () => {
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    ui.setDialogs([
      { ...dialog('inv'), invite: { by: '@x:host' } },
      { ...dialog('p'), pinned: 0.5 },
    ])
    await store.setDialogPinned('inv', true)
    await store.setDialogPinned('p', true)
    expect(h.matrix.setRoomPinned).not.toHaveBeenCalled()
  })
})

// Список диалогов готов к первому открытию мессенджера: с прошлого запуска —
// сразу после входа в аккаунт, свежий — после первого синка, а неудачный вход
// в Matrix повторяется в фоне, не дожидаясь, пока мессенджер откроют.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, dialog, saveSnapshot, snapshotOf } from './messenger-store-fixture'
import { noteReachable, noteUnreachable } from '@/helpers/api/reachability'
import { useTorStore } from '@/stores/tor-store'
import { useMessengerStore } from './messenger-store'
import { SYNC_ERROR_GRACE_MS, useMessengerUiStore } from './messenger-ui-store'
describe('messenger-store: список диалогов до первого открытия', () => {
  it('список с прошлого запуска виден, пока Matrix входит', async () => {
    saveSnapshot('PAlice', [dialog('!a:host'), dialog('!b:host')])
    h.matrix.login.mockImplementationOnce(() => new Promise(() => {}))
    const store = useMessengerStore()

    void store.initMatrix()

    expect(store.dialogs.map((d) => d.id)).toEqual(['!a:host', '!b:host'])
    expect(store.isDialogsLoading).toBe(false)
    // «Вы:» в превью своих сообщений — до того, как клиент назовёт свой id.
    expect(h.chat.currentUser.id).toBe('@50416c696365:matrix.pocketnet.app')
  })

  it('без списка с прошлого запуска — загрузка', () => {
    h.matrix.login.mockImplementationOnce(() => new Promise(() => {}))
    const store = useMessengerStore()
    void store.initMatrix()
    expect(store.dialogs).toEqual([])
    expect(store.isDialogsLoading).toBe(true)
  })

  it('до первого синка неполный список не затирает сохранённый', async () => {
    saveSnapshot('PAlice', [dialog('!a:host'), dialog('!b:host')])
    const store = useMessengerStore()
    await store.initMatrix()
    h.matrix.rooms = [{ dialog: dialog('!a:host') }]

    await store.loadDialogs(true)

    expect(store.dialogs.map((d) => d.id)).toEqual(['!a:host', '!b:host'])
    expect(snapshotOf('PAlice').map((d) => d.id)).toEqual(['!a:host', '!b:host'])
  })

  it('после первого синка список свежий и запоминается до следующего запуска', async () => {
    saveSnapshot('PAlice', [dialog('!old:host')])
    const store = useMessengerStore()
    await store.initMatrix()
    useMessengerUiStore().syncState = 'PREPARED'
    h.matrix.rooms = [{ dialog: dialog('!new:host', 'свежее') }]

    await store.loadDialogs(true)

    expect(store.dialogs.map((d) => d.id)).toEqual(['!new:host'])
    expect(snapshotOf('PAlice').map((d) => d.lastMessage?.text)).toEqual(['свежее'])
    expect(h.chat.hydrateDecryptedCache).toHaveBeenCalled()
  })

  it('открытый чат, которого нет на сервере, остаётся на экране, но не в сохранённом списке', async () => {
    saveSnapshot('PAlice', [dialog('!a:host'), dialog('!gone:host')])
    const store = useMessengerStore()
    await store.initMatrix()
    const ui = useMessengerUiStore()
    ui.activeChatId = '!gone:host'
    ui.syncState = 'PREPARED'
    h.matrix.rooms = [{ dialog: dialog('!a:host') }]

    await store.loadDialogs(true)

    expect(store.dialogs.map((d) => d.id).sort()).toEqual(['!a:host', '!gone:host'])
    expect(snapshotOf('PAlice').map((d) => d.id)).toEqual(['!a:host'])
  })

  // Счётчик не убывал, пока читали: список, начатый раньше, кончался позже и
  // возвращал прежние числа.
  it('начатая раньше загрузка кончилась позже — свежий список не затирает', async () => {
    const store = useMessengerStore()
    await store.initMatrix()
    useMessengerUiStore().syncState = 'PREPARED'
    let release!: () => void
    h.onMapRoom.fn = () => new Promise<void>((r) => (release = r))
    h.matrix.rooms = [{ dialog: { ...dialog('!a:host'), unreadCount: 1 } }]
    const slow = store.loadDialogs(true)
    await vi.waitFor(() => expect(release).toBeTypeOf('function'))

    h.onMapRoom.fn = null
    h.matrix.rooms = [{ dialog: { ...dialog('!a:host'), unreadCount: 0 } }]
    await store.loadDialogs(true)
    release()
    await slow

    expect(store.dialogs.map((d) => d.unreadCount)).toEqual([0])
  })

  it('числа пересчитываются, когда список собран: пока собирался, чат могли прочитать', async () => {
    const store = useMessengerStore()
    await store.initMatrix()
    useMessengerUiStore().syncState = 'PREPARED'
    h.matrix.rooms = [{ dialog: dialog('!a:host') }]
    h.refreshUnreadCounts.mockImplementationOnce(() => {
      // К этому моменту в списке уже новые строки.
      for (const d of useMessengerUiStore().dialogs) d.unreadCount = 0
    })
    await store.loadDialogs(true)
    expect(store.dialogs.map((d) => [d.id, d.unreadCount])).toEqual([['!a:host', 0]])
    expect(snapshotOf('PAlice').map((d) => d.unreadCount)).toEqual([0])
  })

  it('аккаунт сменили посреди загрузки — список не пишется ни одному из них', async () => {
    saveSnapshot('PAlice', [dialog('!alice:host')])
    const store = useMessengerStore()
    await store.initMatrix()
    useMessengerUiStore().syncState = 'PREPARED'
    h.matrix.rooms = [{ dialog: dialog('!x:host') }]
    h.onMapRoom.fn = () => {
      h.auth.address = 'PBob'
    }

    await store.loadDialogs(true)

    expect(snapshotOf('PAlice').map((d) => d.id)).toEqual(['!alice:host'])
    expect(localStorage.getItem('BST_MSG_DIALOGS_PBob')).toBeNull()
  })

  it('удалённый чат не вернётся из сохранённого списка', async () => {
    const store = useMessengerStore()
    await store.initMatrix()
    useMessengerUiStore().syncState = 'PREPARED'
    h.matrix.rooms = [{ dialog: dialog('!a:host') }, { dialog: dialog('!b:host') }]
    await store.loadDialogs(true)

    store.deleteDialog('!a:host')
    await vi.waitFor(() => expect(snapshotOf('PAlice').map((d) => d.id)).toEqual(['!b:host']))
  })

  // 25.11.2026: удалил чат, он остался в списке, по нажатию — «Сервер чатов не
  // нашёл эту переписку».
  const room = (id: string) => ({ roomId: id, dialog: dialog(id) })

  async function withTwoChats() {
    const store = useMessengerStore()
    await store.initMatrix()
    useMessengerUiStore().syncState = 'PREPARED'
    h.matrix.rooms = [room('!a:host'), room('!b:host')]
    await store.loadDialogs(true)
    return store
  }

  it('список перезагрузился, пока сервер удаляет чат, — чат не возвращается', async () => {
    const store = await withTwoChats()
    let left!: () => void
    h.matrix.leaveAndForgetRoom.mockImplementationOnce(() => new Promise((r) => (left = r)))

    store.deleteDialog('!a:host')
    await store.loadDialogs(true)
    expect(store.dialogs.map((d) => d.id)).toEqual(['!b:host'])

    left()
    h.matrix.rooms = [room('!b:host')]
    await store.loadDialogs(true)
    expect(store.dialogs.map((d) => d.id)).toEqual(['!b:host'])
  })

  it('список начал собираться до удаления, кончил после ответа сервера — чата в нём нет', async () => {
    const store = await withTwoChats()
    let mapped = 0
    h.onMapRoom.fn = () => {
      // Обе комнаты уже взяты у клиента: удаляем посреди сборки.
      if (++mapped === 2) store.deleteDialog('!a:host')
    }
    await store.loadDialogs(true)
    h.onMapRoom.fn = null
    expect(store.dialogs.map((d) => d.id)).toEqual(['!b:host'])
  })

  it('сервер не дал удалить — чат на месте и снова в списке после перезагрузки', async () => {
    const store = await withTwoChats()
    h.matrix.leaveAndForgetRoom.mockRejectedValueOnce(new Error('offline'))
    store.deleteDialog('!a:host')
    await vi.waitFor(() => expect(h.toast.error).toHaveBeenCalled())
    expect(store.dialogs.map((d) => d.id).sort()).toEqual(['!a:host', '!b:host'])
    await store.loadDialogs(true)
    expect(store.dialogs.map((d) => d.id).sort()).toEqual(['!a:host', '!b:host'])
  })

  it('вернули в удалённый чат (новое приглашение) — он снова в списке', async () => {
    const store = await withTwoChats()
    store.deleteDialog('!a:host')
    await vi.waitFor(() => expect(snapshotOf('PAlice').map((d) => d.id)).toEqual(['!b:host']))
    h.matrix.rooms = [room('!b:host'), room('!a:host')]
    await store.loadDialogs(true)
    expect(store.dialogs.map((d) => d.id).sort()).toEqual(['!a:host', '!b:host'])
  })
})

describe('messenger-store: смена аккаунта посреди входа и загрузки', () => {
  it('вход прежнего аккаунта кончился после смены — новый его не видит', async () => {
    let aliceLogin!: (ok: boolean) => void
    h.matrix.login.mockImplementationOnce(() => new Promise((resolve) => (aliceLogin = resolve)))
    h.matrix.login.mockImplementationOnce(() => new Promise(() => {}))
    saveSnapshot('PBob', [dialog('!bob:host')])
    const store = useMessengerStore()
    const ui = useMessengerUiStore()
    const alice = store.initMatrix()

    // Сменили аккаунт: resetMessenger → logout + initMatrix.
    store.logout()
    h.auth.address = 'PBob'
    void store.initMatrix()
    expect(ui.isInitInProgress).toBe(true)

    // Вход Алисы вернулся (сервис отдаёт false: клиента он не поставил).
    aliceLogin(false)
    await alice
    expect(store.syncError).toBeNull()
    expect(ui.syncState).not.toBe('ERROR')
    // Вход Боба ещё идёт — его флаг не сброшен чужим входом.
    expect(ui.isInitInProgress).toBe(true)
    expect(store.dialogs.map((d) => d.id)).toEqual(['!bob:host'])
    store.logout()
  })

  it('список прежнего аккаунта, собранный после смены, не попадает в новый', async () => {
    const store = useMessengerStore()
    await store.initMatrix()
    const ui = useMessengerUiStore()
    ui.syncState = 'PREPARED'
    h.matrix.rooms = [{ dialog: dialog('!alice:host') }]
    h.onMapRoom.fn = () => {
      store.logout()
      h.auth.address = 'PBob'
    }

    await store.loadDialogs()

    expect(store.dialogs).toEqual([])
  })
})

describe('messenger-store: свой matrix-id', () => {
  it('компоненты видят свой id и после сброса при входе в аккаунт', async () => {
    const store = useMessengerStore()
    // resetMessenger при каждом входе: logout → chatStore.reset() → initMatrix.
    store.logout()
    await store.initMatrix()
    expect(h.chat.currentUser.id).toBe('@50416c696365:matrix.pocketnet.app')
    expect(store.currentUser.id).toBe('@50416c696365:matrix.pocketnet.app')
  })
})

describe('messenger-store: повтор входа в Matrix в фоне', () => {
  let store: ReturnType<typeof useMessengerStore>

  beforeEach(() => {
    vi.useFakeTimers()
    store = useMessengerStore()
  })

  // Отложенный повтор и подписка на «сеть вернулась» не должны пережить тест.
  afterEach(() => {
    store.logout()
  })

  it.each([null, '{', '{"v":1,"dialogs":[{}]}'])(
    'без Matrix и со снимком %j не ждет сервер и не показывает чужие диалоги',
    async (raw) => {
      saveSnapshot('PAnother', [dialog('!other:host')])
      if (raw) localStorage.setItem('BST_MSG_DIALOGS_PAlice', raw)
      h.matrix.login.mockResolvedValueOnce(false)
      await store.initMatrix()
      expect(store.dialogs).toEqual([])
      expect(store.isDialogsLoading).toBe(false)
      expect(store.isChatsLoading).toBe(false)
      expect(snapshotOf('PAnother').map((d) => d.id)).toEqual(['!other:host'])
    }
  )

  it('после отказа Matrix повтор не ждет ответа ноды с профилем', async () => {
    h.matrix.login.mockResolvedValueOnce(false)
    let release!: () => void
    const stalled = new Promise<void>((resolve) => {
      release = resolve
    })
    h.profiles.fetchProfiles.mockReturnValueOnce(stalled)
    const login = store.initMatrix()
    await vi.advanceTimersByTimeAsync(0)
    try {
      window.dispatchEvent(new Event('online'))
      await vi.advanceTimersByTimeAsync(0)
      expect(h.matrix.login).toHaveBeenCalledTimes(2)
    } finally {
      release()
      await login
    }
  })

  it('готовность Tor будит отложенный вход ровно один раз', async () => {
    const tor = useTorStore()
    tor.available = tor.enabled = true
    tor.status = 'failed'
    h.matrix.login.mockResolvedValueOnce(false)
    await store.initMatrix()
    tor.status = 'ready'
    await vi.advanceTimersByTimeAsync(0)
    expect(h.matrix.login).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(6_000)
    expect(h.matrix.login).toHaveBeenCalledTimes(2)
  })

  it('готовность Tor сохраняет паузу Retry-After', async () => {
    const tor = useTorStore()
    tor.available = tor.enabled = true
    tor.status = 'bootstrapping'
    h.matrix.login.mockImplementationOnce(async (...args: unknown[]) => {
      const report = args[3] as (reason: object) => void
      report({
        stage: 'login',
        kind: 'server',
        status: 429,
        detail: 'HTTP 429',
        retryAfterMs: 30_000,
      })
      return false
    })
    await store.initMatrix()
    tor.status = 'ready'
    await vi.advanceTimersByTimeAsync(29_999)
    expect(h.matrix.login).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(h.matrix.login).toHaveBeenCalledTimes(2)
  })

  it('неудачный вход повторяется сам, без открытия мессенджера', async () => {
    h.matrix.login.mockResolvedValueOnce(false)

    await store.initMatrix()
    // Повтор удался раньше, чем полоса встала: короткий сбой полосой не мигает.
    expect(useMessengerUiStore().syncError).toBe('appMsg.messenger.loginFailed')
    expect(store.syncError).toBeNull()

    await vi.advanceTimersByTimeAsync(5_000)
    expect(h.matrix.login).toHaveBeenCalledTimes(2)
    expect(useMessengerUiStore().syncError).toBeNull()
    await vi.advanceTimersByTimeAsync(SYNC_ERROR_GRACE_MS)
    expect(store.syncError).toBeNull()
  })

  it('вход не удаётся и дальше — полоса с причиной', async () => {
    h.matrix.login.mockResolvedValue(false)

    await store.initMatrix()
    await vi.advanceTimersByTimeAsync(SYNC_ERROR_GRACE_MS)
    expect(store.syncError).toBe('appMsg.messenger.loginFailed')
  })

  it('пауза между повторами растёт', async () => {
    h.matrix.login.mockResolvedValue(false)

    await store.initMatrix()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(h.matrix.login).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(h.matrix.login).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(h.matrix.login).toHaveBeenCalledTimes(3)
  })

  it('вернулась сеть — повтор сразу', async () => {
    h.matrix.login.mockResolvedValueOnce(false)
    await store.initMatrix()

    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(h.matrix.login).toHaveBeenCalledTimes(2)
  })

  it('сеть была, а Bastyon молчал — ответил: повтор входа сразу, без паузы', async () => {
    h.matrix.login.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    await store.initMatrix()

    noteUnreachable()
    noteReachable()
    await vi.advanceTimersByTimeAsync(0)
    expect(h.matrix.login).toHaveBeenCalledTimes(2)

    // Вход удался — подписка снята: следующий ответ Bastyon вход не повторяет.
    noteUnreachable()
    noteReachable()
    await vi.advanceTimersByTimeAsync(0)
    expect(h.matrix.login).toHaveBeenCalledTimes(2)
  })

  it('выход из аккаунта отменяет повтор', async () => {
    h.matrix.login.mockResolvedValue(false)
    await store.initMatrix()

    store.logout()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(h.matrix.login).toHaveBeenCalledTimes(1)
  })
})

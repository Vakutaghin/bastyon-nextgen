import { describe, expect, it, vi } from 'vitest'
import {
  matrix,
  client,
  setup,
  fakeRoom,
  matrixReady,
  stuckDecrypt,
  type Ev,
} from './loading-fixture'
import type { Message } from '../../types'
it('exports earlier pages and local history without opening or marking the room read', async () => {
  const { api, archive, uiStore } = setup()
  const event = (ts: number) => ({ id: '$' + ts, ts, getTs: () => ts })
  const events = [event(30)]
  let token: string | null = 'page'
  const timeline = { getEvents: () => events, getPaginationToken: () => token }
  matrix.getRoom.mockReturnValue({ getLiveTimeline: () => timeline, getMyMembership: () => 'join' })
  matrix.getClient.mockReturnValue({
    paginateEventTimeline: async () => {
      events.unshift(event(20))
      token = null
      return false
    },
  })
  archive.readChat.mockResolvedValue([{ id: '$10', timestamp: 10, text: 'archive' } as Message])
  expect((await api.exportHistory('room', 0, 30, () => {})).map((m) => m.id)).toEqual([
    '$10',
    '$20',
  ])
  expect(uiStore.activeChatId).toBeNull()
})

describe('useMessageLoading: поиск по чату листает историю глубже ленты', () => {
  const ev = (n: number) => ({ id: `$${n}`, ts: n, event_id: `$${n}` })
  const range = (from: number, to: number) =>
    Array.from({ length: to - from }, (_, i) => ev(from + i))

  /** Комната: в ленте `live`, на сервере старше — `older`; страница — `limit` самых поздних из них. */
  function roomWithHistory(live: Ev[], older: Ev[]) {
    const events = [...live] as Ev[]
    const timeline = {
      getEvents: () => events,
      getPaginationToken: () => (older.length ? 'token' : null),
    }
    const room = {
      roomId: '!a:host',
      events,
      loadMembersIfNeeded: vi.fn(async () => {}),
      getLiveTimeline: () => timeline,
    }
    client.paginateEventTimeline.mockImplementation((async (
      _timeline: unknown,
      opts: { limit: number }
    ) => {
      events.unshift(...older.splice(Math.max(0, older.length - opts.limit)))
      return older.length > 0
    }) as never)
    return room
  }

  async function opened(live: Ev[], older: Ev[]) {
    const s = setup()
    const room = roomWithHistory(live, older)
    matrixReady(s.uiStore, [room])
    await s.api.loadMessages('!a:host')
    client.paginateEventTimeline.mockClear()
    return { ...s, room }
  }

  it('страница истории — поиску, а лента чата не меняется', async () => {
    const { api, messages } = await opened(range(200, 240), range(0, 200))
    const page = await api.scanHistory('!a:host')
    expect(page.messages.map((m) => m.id)).toEqual(range(100, 200).map((e) => e.id))
    expect(page.exhausted).toBe(false)
    expect(messages['!a:host']).toHaveLength(40)
    const last = await api.scanHistory('!a:host')
    expect(last.exhausted).toBe(true)
    expect((await api.scanHistory('!a:host')).messages).toEqual([])
  })

  it('после поиска подгрузка выше разбирает уже долистанное, не спрашивая сервер', async () => {
    const { api, messages } = await opened(range(200, 240), range(0, 200))
    await api.scanHistory('!a:host')
    await api.loadMoreMessages('!a:host')
    expect(client.paginateEventTimeline).toHaveBeenCalledTimes(1)
    expect(messages['!a:host']).toHaveLength(140)
    // Разобрано — следующая подгрузка снова идёт к серверу.
    await api.loadMoreMessages('!a:host')
    expect(client.paginateEventTimeline).toHaveBeenCalledTimes(2)
  })

  it('пришло новое сообщение — подгрузка выше всё равно идёт к серверу', async () => {
    const { api, room, messages } = await opened(range(200, 240), range(0, 200))
    room.events.push(ev(300))
    await api.loadMoreMessages('!a:host')
    expect(client.paginateEventTimeline).toHaveBeenCalledTimes(1)
    expect(messages['!a:host']?.[0]?.id).toBe('$170')
  })

  it('переход к найденному — лента догружается до него страницами поиска', async () => {
    const { api, messages, archive } = await opened(range(200, 240), range(0, 200))
    expect(await api.revealMessage('!a:host', { id: '$50', timestamp: 50 })).toBe(true)
    expect(messages['!a:host']?.some((m) => m.id === '$50')).toBe(true)
    expect(client.paginateEventTimeline).toHaveBeenCalledTimes(2)
    expect(archive.mergeInto).toHaveBeenLastCalledWith(
      '!a:host',
      expect.any(Array),
      expect.objectContaining({ until: 50 })
    )
  })

  it('сообщения нет нигде — false, а не бесконечная подгрузка', async () => {
    const { api } = await opened(range(200, 240), range(100, 200))
    expect(await api.revealMessage('!a:host', { id: '$5', timestamp: 5 })).toBe(false)
    expect(client.paginateEventTimeline.mock.calls.length).toBeLessThan(5)
  })

  it('поиск по всем чатам: лента комнаты с устройства — без запросов и не трогая ленту чата', async () => {
    const { api, uiStore, messages } = setup()
    const room = fakeRoom('!b:host', [
      { id: '$1', ts: 1 },
      { id: '$2', ts: 2 },
    ])
    matrixReady(uiStore, [room])
    const first = await api.recentMessages('!b:host')
    expect(first.map((m) => m.id)).toEqual(['$1', '$2'])
    expect(messages['!b:host']).toBeUndefined()
    expect(client.paginateEventTimeline).not.toHaveBeenCalled()
    // Та же лента — разобранное помнится; пришло новое — разбирается заново.
    expect(await api.recentMessages('!b:host')).toBe(first)
    room.events.push({ id: '$3', ts: 3 })
    expect((await api.recentMessages('!b:host')).map((m) => m.id)).toEqual(['$1', '$2', '$3'])
    expect(await api.recentMessages('!none:host')).toEqual([])
  })

  it('поиск по всем чатам: что не расшифровалось быстро — не ждёт и найдётся в следующий раз', async () => {
    const { api, uiStore } = setup()
    matrixReady(uiStore, [
      fakeRoom('!b:host', [
        { id: '$ok', ts: 1 },
        { id: '$stuck', ts: 2 },
      ]),
    ])
    stuckDecrypt.add('$stuck')
    const pending = api.recentMessages('!b:host')
    await vi.advanceTimersByTimeAsync(1_500)
    expect((await pending).map((m) => m.id)).toEqual(['$ok'])
    stuckDecrypt.clear()
    expect((await api.recentMessages('!b:host')).map((m) => m.id)).toEqual(['$ok', '$stuck'])
  })

  it('цитата на сообщение, которого нет, — лента, ушедшая раньше его времени, дальше не листается', async () => {
    const { api } = await opened(range(200, 240), range(0, 200))
    expect(await api.revealMessage('!a:host', { id: '$gone', timestamp: 150 })).toBe(false)
    expect(client.paginateEventTimeline).toHaveBeenCalledTimes(1)
  })

  it('переход к дате — лента догружается, пока не появится то, что было раньше', async () => {
    const { api, messages, archive } = await opened(range(200, 240), range(0, 200))
    expect(await api.revealDate('!a:host', 150)).toBe(true)
    expect((messages['!a:host']?.[0] as Message | undefined)?.timestamp).toBeLessThan(150)
    expect(client.paginateEventTimeline).toHaveBeenCalledTimes(1)
    expect(archive.mergeInto).toHaveBeenLastCalledWith(
      '!a:host',
      expect.any(Array),
      expect.objectContaining({ until: 150 })
    )
    // Переписка начинается позже даты — дошли до начала, false.
    expect(await api.revealDate('!a:host', -5)).toBe(false)
    expect(messages['!a:host']?.[0]?.id).toBe('$0')
  })

  it('время процитированного: из ленты комнаты, из копии на устройстве, у сервера', async () => {
    const { api, room, archive } = await opened(range(200, 240), [])
    const withLookup = room as typeof room & { findEventById?: (id: string) => unknown }
    withLookup.findEventById = (id) => (id === '$210' ? { getTs: () => 210 } : undefined)
    expect(await api.messageTime('!a:host', '$210')).toBe(210)

    Object.assign(archive, {
      hasCopy: () => true,
      readChat: vi.fn(async () => [{ id: '$old', timestamp: 7 }]),
    })
    expect(await api.messageTime('!a:host', '$old')).toBe(7)

    const fetchRoomEvent = vi.fn(async (_room: string, id: string) => {
      if (id === '$srv') return { origin_server_ts: 42 }
      throw new Error('M_NOT_FOUND')
    })
    Object.assign(client, { fetchRoomEvent })
    try {
      expect(await api.messageTime('!a:host', '$srv')).toBe(42)
      expect(await api.messageTime('!a:host', '$nowhere')).toBeNull()
    } finally {
      delete (client as { fetchRoomEvent?: unknown }).fetchRoomEvent
    }
  })

  it('поиск сбросили посреди перехода — останавливается', async () => {
    const { api } = await opened(range(200, 240), range(0, 200))
    let stop = false
    client.paginateEventTimeline.mockImplementationOnce((async () => {
      stop = true
      return true
    }) as never)
    expect(await api.revealMessage('!a:host', { id: '$5', timestamp: 5 }, () => stop)).toBe(false)
    expect(client.paginateEventTimeline).toHaveBeenCalledTimes(1)
  })
})

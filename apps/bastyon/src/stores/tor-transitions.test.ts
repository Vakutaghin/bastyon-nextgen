import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { torStoreHooks, useTorStore, type TorStatus } from './tor-store'
import { TOR_MEDIA_META_ID } from '@/helpers/tor/tor-media-policy'

const { invoke, listen } = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen }))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { promise, resolve, reject }
}

function snapshot(status: TorStatus, revision: number, generation = 1) {
  return { status, revision, generation, bootstrap_pct: 0, bridge_kind: 'none' }
}

const handlers = new Map<string, Set<(event: { payload: unknown }) => void>>()
const commands = (cmd: string) => invoke.mock.calls.filter(([name]) => name === cmd)
const answer = async (name: string) => {
  if (name === 'tor_confirm_route') return true
  if (name === 'tor_set_bridges')
    return {
      snapshot: {
        ...snapshot('off', 1, 0),
        bridge_kind: useTorStore().bridgeKind,
        use_bridges: useTorStore().bridgeKind !== 'none',
      },
      rejected: [],
    }
  if (name === 'tor_start') return snapshot('bootstrapping', 3)
  if (name === 'tor_stop') return snapshot('off', 4, 2)
  return snapshot('off', 2, 0)
}

describe('смена маршрута Tor', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useTorStore().available = true
    localStorage.clear()
    document.getElementById(TOR_MEDIA_META_ID)?.remove()
    torStoreHooks.reload = vi.fn()
    handlers.clear()
    invoke.mockReset().mockImplementation(answer)
    listen.mockReset().mockImplementation(async (event, callback) => {
      if (!handlers.has(event)) handlers.set(event, new Set())
      handlers.get(event)!.add(callback)
      return () => handlers.get(event)!.delete(callback)
    })
  })

  it.each([true, false])('отмена до guard, поздний ответ %s', async (success) => {
    const tor = useTorStore()
    const guard = deferred<boolean>()
    invoke.mockImplementationOnce(() => guard.promise)
    const starting = tor.enable()
    await vi.waitFor(() => expect(commands('tor_confirm_route')).toHaveLength(1))
    await tor.disable()
    if (success) guard.resolve(true)
    else guard.reject(new Error('tor_webview'))
    await starting
    expect(commands('tor_start')).toHaveLength(0)
    expect(tor.routingMode).toBe('direct')
    expect(tor.status).toBe('off')
  })

  it('не ждет установки, игнорирует старый старт после stop и повторного включения', async () => {
    const tor = useTorStore()
    const pending = deferred<unknown>()
    const stop = deferred<unknown>()
    invoke.mockImplementation(async (cmd) => {
      if (cmd === 'tor_stop') return stop.promise
      if (cmd === 'tor_start')
        return commands(cmd).length === 1 ? pending.promise : snapshot('ready', 6, 3)
      return answer(cmd)
    })
    const first = tor.enable()
    await vi.waitFor(() => expect(commands('tor_start')).toHaveLength(1))
    const off = tor.disable()
    const second = tor.enable()
    expect(tor.routingMode).toBe('wait')
    stop.resolve(snapshot('off', 4, 2))
    await Promise.all([off, second])
    pending.resolve(snapshot('failed', 3))
    await first
    expect(commands('tor_start')).toEqual([
      ['tor_start', { generation: 0 }],
      ['tor_start', { generation: 2 }],
    ])
    expect(tor.routingMode).toBe('tor')
    expect(torStoreHooks.reload).not.toHaveBeenCalled()
    expect(localStorage.getItem('tor:enabled')).toBe('1')
  })

  it.each([true, false])(
    'отказ stop не запускает ядро снова и не открывает direct, restart=%s',
    async (restart) => {
      const tor = useTorStore()
      await tor.enable()
      invoke.mockImplementation(async (cmd) => {
        if (cmd === 'tor_stop') throw new Error('ipc')
        return answer(cmd)
      })
      if (restart) await tor.restart()
      else await tor.disable()
      expect(tor.routingMode).toBe('failed')
      expect(commands('tor_start')).toHaveLength(1)
      expect(localStorage.getItem('tor:enabled')).toBe('1')
    }
  )

  it.each(['tor:state', 'tor:install-progress'])(
    'сбой %s, общий запуск и одна подписка',
    async (failed) => {
      const tor = useTorStore()
      const add = listen.getMockImplementation()!
      let first = true
      listen.mockImplementation(async (name, cb) => {
        if (first && name === failed) {
          first = false
          throw new Error('registration')
        }
        return add(name, cb)
      })
      await Promise.all([tor.hydrate(), tor.hydrate()])
      await tor.hydrate()
      expect(handlers.get('tor:state')?.size).toBe(1)
      expect(handlers.get('tor:install-progress')?.size).toBe(1)
      expect(commands('tor_start')).toHaveLength(1)
      const [event] = [...handlers.get('tor:state')!]
      event!({ payload: snapshot('ready', 10) })
      event!({ payload: snapshot('starting', 9) })
      expect(tor.routingMode).toBe('tor')
      invoke.mockResolvedValueOnce(snapshot('failed', 11))
      await Promise.all([tor.refreshRoute(), tor.refreshRoute()])
      expect(tor.routingMode).toBe('failed')
      expect(commands('tor_status')).toHaveLength(2)
    }
  )

  it('после двух отказов подписки ждет ручного повтора', async () => {
    const tor = useTorStore()
    listen.mockRejectedValueOnce(new Error('ipc')).mockRejectedValueOnce(new Error('ipc'))
    await tor.hydrate()
    expect(tor.routingMode).toBe('failed')
    expect(listen).toHaveBeenCalledTimes(2)
    expect(commands('tor_start')).toHaveLength(0)
    tor.retryRoute()
    await tor.hydrate()
    expect(commands('tor_start')).toHaveLength(1)
    expect(tor.routingMode).toBe('wait')
  })
})

describe('восстановление Tor', () => {
  it.each(['process_exited', 'local_transport'] as const)(
    'не больше двух автоматических повторов за пять минут, %s',
    async (code) => {
      vi.useFakeTimers()
      try {
        setActivePinia(createPinia())
        const tor = useTorStore()
        tor.available = tor.enabled = true
        const restart = vi.spyOn(tor, 'restart').mockResolvedValue()
        const fail = (revision: number) =>
          tor.applySnapshot({ ...snapshot('failed', revision), error_code: code } as never)
        fail(10)
        fail(11)
        await vi.advanceTimersByTimeAsync(1000)
        expect(restart).toHaveBeenCalledTimes(1)
        fail(12)
        await vi.advanceTimersByTimeAsync(5000)
        fail(13)
        await vi.advanceTimersByTimeAsync(60000)
        expect(restart).toHaveBeenCalledTimes(2)
        await vi.advanceTimersByTimeAsync(300000)
        fail(14)
        invoke.mockReset().mockResolvedValue(snapshot('off', 15))
        await tor.disable({ keepPolicy: true })
        await vi.advanceTimersByTimeAsync(10000)
        expect(restart).toHaveBeenCalledTimes(2)
        expect(tor.routingMode).toBe('direct')
      } finally {
        vi.useRealTimers()
      }
    }
  )
})

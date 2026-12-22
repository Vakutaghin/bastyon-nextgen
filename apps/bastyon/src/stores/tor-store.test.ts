// tor-store: медиа-политика при включении и перезагрузка при выключении (V21).

import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }))

import { TOR_MEDIA_META_ID } from '@/helpers/tor/tor-media-policy'
import { onTorEnabled, torStoreHooks, useTorStore } from './tor-store'

const ack = (kind = 'auto') => ({
  snapshot: { ...snapshot('off'), bridge_kind: kind, use_bridges: kind !== 'none' },
  rejected: [],
  accepted: [],
})

const snapshot = (status: string) => ({
  status,
  bootstrap_pct: 0,
  message: null,
  socks_port: 9250,
  control_port: 9251,
  use_bridges: false,
  bridge_kind: 'none',
})

describe('tor-store media policy', () => {
  let reload: ReturnType<typeof vi.fn>

  beforeEach(() => {
    setActivePinia(createPinia())
    document.getElementById(TOR_MEDIA_META_ID)?.remove()
    document.documentElement.classList.remove('tor-media-blocked')
    invoke.mockReset()
    invoke.mockImplementation(async (cmd: string, args?: { payload?: { kind: string } }) => {
      if (cmd === 'tor_set_bridges') return ack(args?.payload?.kind)
      if (cmd === 'tor_confirm_route') return true
      if (cmd === 'tor_start') return snapshot('bootstrapping')
      if (cmd === 'tor_stop') return snapshot('off')
      return snapshot('off')
    })
    reload = vi.fn()
    torStoreHooks.reload = reload
  })
  afterEach(() => {
    document.getElementById(TOR_MEDIA_META_ID)?.remove()
  })

  it('enable() применяет CSP до tor_start', async () => {
    const store = useTorStore()
    store.available = true
    let cspAtStart = false
    invoke.mockImplementation(async (cmd: string, args?: { payload?: { kind: string } }) => {
      if (cmd === 'tor_set_bridges') return ack(args?.payload?.kind)
      if (cmd === 'tor_confirm_route') return true
      if (cmd === 'tor_start') cspAtStart = !!document.getElementById(TOR_MEDIA_META_ID)
      return snapshot('bootstrapping')
    })
    await store.enable()
    expect(cspAtStart).toBe(true)
    expect(store.wantsTor).toBe(true)
    expect(store.routingMode).toBe('wait')
  })

  it('disable() после применённой политики перезагружает документ', async () => {
    const store = useTorStore()
    store.available = true
    await store.enable()
    await store.disable()
    expect(invoke).toHaveBeenCalledWith('tor_stop', undefined)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(store.routingMode).toBe('direct')
  })

  it('disable() без политики (Tor не включался) не перезагружает', async () => {
    const store = useTorStore()
    store.available = true
    await store.disable()
    expect(reload).not.toHaveBeenCalled()
  })

  it('applyAndRestart (мосты) не перезагружает — политика остаётся', async () => {
    const store = useTorStore()
    store.available = true
    await store.enable()
    await store.applyAndRestart({ useBridges: true, kind: 'snowflake' })
    expect(reload).not.toHaveBeenCalled()
    expect(store.enabled).toBe(true)
    expect(document.getElementById(TOR_MEDIA_META_ID)).not.toBeNull()
  })

  it('перезапуск ни на миг не открывает прямой путь; Rust знает, что это перезапуск', async () => {
    const store = useTorStore()
    store.available = true
    await store.enable()
    const modes: string[] = []
    invoke.mockImplementation(async (cmd: string, args?: { payload?: { kind: string } }) => {
      if (cmd === 'tor_set_bridges') return ack(args?.payload?.kind)
      if (cmd === 'tor_confirm_route') return true
      modes.push(`${cmd}:${store.routingMode}`)
      if (cmd === 'tor_start') return snapshot('bootstrapping')
      return snapshot('off')
    })
    await store.applyAndRestart({ useBridges: true, kind: 'obfs4' })
    expect(invoke).toHaveBeenCalledWith('tor_stop', { restart: true })
    expect(modes.filter((m) => /^tor_(stop|start):/.test(m))).toEqual([
      'tor_stop:wait',
      'tor_start:wait',
    ])
    expect(store.routingMode).toBe('wait')
  })

  it('onTorEnabled — только при включении, не при запуске с уже включённым', async () => {
    const cb = vi.fn()
    const off = onTorEnabled(cb)
    try {
      const store = useTorStore()
      store.available = true
      store.enabled = false
      await store.enable()
      expect(cb).toHaveBeenCalledTimes(1)
      await store.enable()
      expect(cb).toHaveBeenCalledTimes(1)
    } finally {
      off()
    }
  })

  it('failed — routingMode failed, не direct', async () => {
    const store = useTorStore()
    store.available = true
    invoke.mockImplementation(async (cmd: string, args?: { payload?: { kind: string } }) => {
      if (cmd === 'tor_set_bridges') return ack(args?.payload?.kind)
      if (cmd === 'tor_confirm_route') return true
      if (cmd === 'tor_start') throw new Error('SHA256 mismatch')
      return snapshot('off')
    })
    await store.enable()
    expect(store.status).toBe('failed')
    expect(store.routingMode).toBe('failed')
  })
})

describe('tor-store bridges', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    invoke.mockReset()
  })

  it('кто мосты не выбирал, получает автоподбор', () => {
    const store = useTorStore()
    expect(store.bridgeKind).toBe('auto')
    expect(store.useBridges).toBe(true)
  })

  it('сохранённый выбор остаётся, незнакомое значение — автоподбор', () => {
    localStorage.setItem('tor:bridges:kind', 'none')
    expect(useTorStore().bridgeKind).toBe('none')
    expect(useTorStore().useBridges).toBe(false)

    setActivePinia(createPinia())
    localStorage.setItem('tor:bridges:kind', 'obfs3-legacy')
    expect(useTorStore().bridgeKind).toBe('auto')
  })

  it('применяет только подтвержденные строки, один раз перед остановкой', async () => {
    const store = useTorStore()
    store.available = store.enabled = true
    const accepted = ['203.0.113.1:443']
    const custom = { ...snapshot('ready'), bridge_kind: 'custom', use_bridges: true }
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'tor_set_bridges') return { snapshot: custom, rejected: ['garbage'], accepted }
      return cmd === 'tor_stop' ? snapshot('off') : custom
    })
    await store.applyAndRestart({
      useBridges: true,
      kind: 'custom',
      customBridges: '203.0.113.1:443\ngarbage\n',
    })
    expect(invoke.mock.calls.map(([cmd]) => cmd)).toEqual([
      'tor_set_bridges',
      'tor_stop',
      'tor_start',
    ])
    expect(store.rejectedBridges).toEqual(['garbage'])
    setActivePinia(createPinia())
    expect(useTorStore().customBridges).toBe(accepted[0])
    expect(useTorStore().bridgeKind).toBe('custom')
  })

  it.each(['refused', 'empty', 'wrong'])(
    'отказ %s сохраняет маршрут, выбор и настройки',
    async (reason) => {
      const store = useTorStore()
      store.available = store.enabled = true
      store.status = 'ready'
      invoke.mockImplementation(async () => {
        if (reason === 'refused') throw new Error('ipc')
        return {
          snapshot: snapshot('ready'),
          rejected: [],
          accepted: reason === 'empty' ? [] : ['203.0.113.1:443'],
        }
      })
      await expect(
        store.applyAndRestart({ useBridges: true, kind: 'custom', customBridges: 'wrong' })
      ).rejects.toThrow()
      expect(store.isReady).toBe(true)
      expect(store.bridgeKind).toBe('auto')
      expect(localStorage.getItem('tor:bridges:kind')).toBeNull()
      expect(invoke).toHaveBeenCalledTimes(1)
    }
  )

  it('снимок автоподбора доходит до стора', () => {
    const store = useTorStore()
    store.applySnapshot({
      ...snapshot('bootstrapping'),
      bridge_kind: 'auto',
      active_transport: 'webtunnel',
      attempt: 2,
      country: 'ru',
      stalled: true,
      fetching_bridges: false,
      error_code: null,
    } as never)
    expect(store.activeTransport).toBe('webtunnel')
    expect(store.attempt).toBe(2)
    expect(store.country).toBe('ru')
    expect(store.stalled).toBe(true)

    // Старый бэкенд без новых полей не ломает стор.
    store.applySnapshot(snapshot('ready') as never)
    expect(store.activeTransport).toBeNull()
    expect(store.stalled).toBe(false)
  })

  it('requestBridges отдаёт мосты от Moat', async () => {
    const store = useTorStore()
    store.available = true
    invoke.mockResolvedValue({ country: 'ru', bridges: ['webtunnel [2001:db8::1]:443 url=x'] })
    await expect(store.requestBridges()).resolves.toEqual({
      country: 'ru',
      bridges: ['webtunnel [2001:db8::1]:443 url=x'],
    })
    expect(invoke).toHaveBeenCalledWith('tor_request_bridges', { generation: 0, throughTor: false })
  })

  it('не принимает мосты после смены поколения и не повторяет через meek', async () => {
    const store = useTorStore()
    store.available = true
    store.status = 'ready'
    store.session.generation = 7
    invoke.mockImplementationOnce(async () => {
      store.session.generation = 8
      return { country: null, bridges: ['late'] }
    })
    await expect(store.requestBridges()).rejects.toThrow('tor_cancelled')
    expect(invoke).toHaveBeenCalledWith('tor_request_bridges', { generation: 7, throughTor: true })
    expect(invoke).toHaveBeenCalledTimes(1)
  })
})

describe('tor-store hydrate', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    invoke.mockReset()
  })

  it('разрешает прямой старт Tauri только после ответа Rust', async () => {
    const store = useTorStore()
    store.available = true
    let confirm!: (v: boolean) => void
    invoke.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        confirm = resolve
      })
    )
    const start = store.prepareRoute()
    expect(store.routingMode).toBe('wait')
    confirm(false)
    await start
    expect(invoke).toHaveBeenCalledWith('tor_confirm_route', { enabled: false })
    expect(store.routingMode).toBe('direct')
  })

  it('восстанавливает нативный выбор Tauri после потери localStorage', async () => {
    const store = useTorStore()
    store.available = true
    invoke.mockResolvedValue(true)
    await store.prepareRoute()
    expect(store.enabled).toBe(true)
    expect(store.routingMode).toBe('wait')
    expect(localStorage.getItem('tor:enabled')).toBe('1')
    expect(invoke).toHaveBeenLastCalledWith('tor_confirm_route', { enabled: true })
  })

  it('подтверждает сохраненный Tor до запуска ядра', async () => {
    localStorage.setItem('tor:enabled', '1')
    const store = useTorStore()
    store.available = true
    invoke.mockImplementation(async (cmd: string) =>
      cmd === 'tor_confirm_route' ? true : cmd === 'tor_set_bridges' ? ack() : snapshot('off')
    )
    await store.hydrate()
    expect(invoke.mock.calls[0]).toEqual(['tor_confirm_route', { enabled: true }])
    expect(store.routingMode).toBe('wait')
    expect(invoke).toHaveBeenCalledWith('tor_start', undefined)
  })

  it('при отказе Rust или повреждении флага не открывает сеть', async () => {
    const store = useTorStore()
    store.available = true
    invoke.mockRejectedValueOnce(new Error('ipc'))
    await store.hydrate()
    expect(store.routingMode).toBe('failed')
    setActivePinia(createPinia())
    localStorage.setItem('tor:enabled', '?')
    const second = useTorStore()
    second.available = true
    await second.hydrate()
    expect(second.routingMode).toBe('failed')
    expect(second.routeProblem).toBe('storage')
    expect(invoke).toHaveBeenCalledTimes(1)
  })

  it('пустой результат старой настройки не скрывает редактирование мостов', async () => {
    localStorage.setItem('tor:enabled', '1')
    localStorage.setItem('tor:bridges:kind', 'custom')
    localStorage.setItem('tor:bridges:custom', 'invalid')
    const store = useTorStore()
    store.available = true
    invoke.mockImplementation(async (cmd: string) =>
      cmd === 'tor_confirm_route' ? true : ack('none')
    )
    await store.hydrate()
    expect(store.routeProblem).toBeNull()
    expect(store.errorCode).toBe('no_valid_bridges')
    expect(store.customBridges).toBe('invalid')
    expect(store.routingMode).toBe('failed')
    expect(invoke.mock.calls.some(([cmd]) => cmd === 'tor_start')).toBe(false)
  })

  it('сохранённый выбор мостов переживает перезапуск Rust', async () => {
    localStorage.setItem('tor:bridges:kind', 'auto')
    // Rust только что запущен: мосты в его состоянии — по умолчанию.
    let rustKind = 'none'
    invoke.mockImplementation(async (cmd: string, args?: { payload?: { kind: string } }) => {
      if (cmd === 'tor_confirm_route') return false
      if (cmd === 'tor_set_bridges') {
        rustKind = args!.payload!.kind
        return {
          snapshot: { ...snapshot('off'), bridge_kind: rustKind, use_bridges: rustKind !== 'none' },
          rejected: [],
        }
      }
      return { ...snapshot('off'), bridge_kind: rustKind, use_bridges: rustKind !== 'none' }
    })
    const store = useTorStore()
    store.available = true
    await store.hydrate()
    expect(rustKind).toBe('auto')
    expect(store.bridgeKind).toBe('auto')
  })
})

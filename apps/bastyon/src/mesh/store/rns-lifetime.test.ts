import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RnsEvent } from '../reticulum/rns-api'
import { useReticulumStore } from './reticulum-store'

const h = vi.hoisted(() => {
  const auth = { address: 'account-a', keyPair: { privateKey: new Uint8Array(32).fill(1) } }
  const hub = { name: 'hub.test', kind: 'tcp', online: true, started: true }
  return {
    auth,
    hub,
    emit: (_ev: RnsEvent) => {},
    receiveLxmf: vi.fn(),
    start: vi.fn(async (_opts: unknown, cb: (ev: RnsEvent) => void) => {
      h.emit = cb
      return { address: 'ab'.repeat(16), identityHash: 'ac'.repeat(16) }
    }),
    stop: vi.fn(async () => {}),
    sync: vi.fn(async (_request: number) => {}),
    setNode: vi.fn(async () => {}),
    status: vi.fn(async () => ({ running: true, interfaces: [{ ...hub }] })),
  }
})
vi.mock('@/blockchain', () => ({ useAuthStore: () => h.auth }))
import { useTorStore } from '@/stores/tor-store'
vi.mock('./mesh-chat-store', () => ({
  useMeshChatStore: () => ({ ensureLoaded: async () => {}, receiveLxmf: h.receiveLxmf }),
}))
vi.mock('./mesh-routes-store', () => ({
  BINDING_KIND: 'test',
  useMeshRoutesStore: () => ({ teachNode: vi.fn() }),
}))
vi.mock('../reticulum/rns-api', () => ({
  isRnsAvailable: () => true,
  rnsStart: h.start,
  rnsStop: h.stop,
  rnsStatus: h.status,
  rnsSync: h.sync,
  rnsSetPropagationNode: h.setNode,
}))
vi.mock('../reticulum/identity', () => ({
  accountKeyBytes: (key: unknown) => key,
  deriveRnsIdentity: async () => new Uint8Array(64),
}))

const node = 'fe'.repeat(16)
const done = () => h.emit({ kind: 'sync', state: 'done', received: 1 })
const link = (online: boolean) => {
  h.hub.online = online
  h.emit({ kind: 'interface', name: h.hub.name, online })
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  vi.clearAllMocks()
  vi.useFakeTimers()
  h.auth.address = 'account-a'
  h.hub.online = true
  h.hub.started = true
})
afterEach(async () => {
  await useReticulumStore().stop()
  vi.useRealTimers()
})

it('keeps manual mode by default, waits for completion, polls on schedule and limits flapping', async () => {
  const rns = useReticulumStore()
  await rns.start()
  await rns.sync()
  await rns.updateConfig({ propagationNode: node })
  await vi.advanceTimersByTimeAsync(600_000)
  expect(h.sync).not.toHaveBeenCalled()
  await rns.updateConfig({ syncMinutes: 5 })
  await vi.advanceTimersByTimeAsync(0)
  expect(h.sync).toHaveBeenCalledTimes(1)
  h.emit({ kind: 'sync', state: 'receiving', received: 0 })
  await rns.sync()
  await rns.updateConfig({ propagationNode: null })
  expect(rns.config.propagationNode).toBe(node)
  await vi.advanceTimersByTimeAsync(600_000)
  expect(h.sync).toHaveBeenCalledTimes(1)
  done()
  await vi.advanceTimersByTimeAsync(299_999)
  expect(h.sync).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(h.sync).toHaveBeenCalledTimes(2)
  done()
  link(false)
  link(true)
  link(true)
  await vi.advanceTimersByTimeAsync(59_999)
  expect(h.sync).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1)
  expect(h.sync).toHaveBeenCalledTimes(3)
  done()
  link(false)
  await vi.advanceTimersByTimeAsync(600_000)
  expect(h.sync).toHaveBeenCalledTimes(3)
  link(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(h.sync).toHaveBeenCalledTimes(4)
  done()
  await rns.stop()
  link(true)
  await rns.sync()
  await vi.advanceTimersByTimeAsync(600_000)
  expect(h.sync).toHaveBeenCalledTimes(4)
  expect(rns.syncState).toBeNull()
  expect(vi.getTimerCount()).toBe(0)
})

it('recovers from rejected commands, retains the previous selection and can disable polling', async () => {
  const rns = useReticulumStore()
  await rns.updateConfig({ propagationNode: node, syncMinutes: 15 })
  h.sync.mockRejectedValueOnce(new Error('timeout'))
  await rns.start()
  await vi.advanceTimersByTimeAsync(0)
  expect(rns.syncState?.state).toBe('failed')
  await rns.updateConfig({ syncMinutes: 0 })
  h.setNode.mockRejectedValueOnce(new Error('offline'))
  await expect(rns.updateConfig({ propagationNode: null })).rejects.toThrow('offline')
  expect(rns.config.propagationNode).toBe(node)
  await rns.sync()
  done()
  await vi.advanceTimersByTimeAsync(1_800_000)
  expect(h.sync).toHaveBeenCalledTimes(2)
  await rns.updateConfig({ propagationNode: null })
  await rns.sync()
  expect(h.sync).toHaveBeenCalledTimes(2)
})

it('invalidates queued restarts and stale events while stopping', async () => {
  const rns = useReticulumStore()
  h.hub.started = false
  h.hub.online = false
  await rns.start()
  let release!: () => void
  h.stop.mockImplementationOnce(
    () =>
      new Promise<void>((r) => {
        release = r
      })
  )
  await vi.advanceTimersByTimeAsync(60_000)
  expect(h.stop).toHaveBeenCalledTimes(1)
  const stopped = rns.stop()
  release()
  await stopped
  await vi.advanceTimersByTimeAsync(900_000)
  expect(h.start).toHaveBeenCalledTimes(1)
  expect(rns.status).toBe('idle')
  expect(vi.getTimerCount()).toBe(0)
})

it('serializes account changes during native startup and discards late packets', async () => {
  let release!: () => void
  h.start.mockImplementationOnce(async (_, emit) => {
    h.emit = emit
    await new Promise<void>((r) => {
      release = r
    })
    return { address: 'old', identityHash: 'old' }
  })
  const rns = useReticulumStore()
  const first = rns.start()
  await vi.advanceTimersByTimeAsync(0)
  const stale = h.emit
  const reset = rns.reset()
  h.auth.address = 'account-b'
  const second = rns.start()
  release()
  await Promise.all([first, reset, second])
  expect(h.stop).toHaveBeenCalledTimes(1)
  expect(rns.address).toBe('ab'.repeat(16))
  const packet = {
    kind: 'message',
    method: 'propagated',
    id: 'old',
    signed: true,
    signature: 'verified',
    title: '',
    timestamp: 0,
    from: node,
    content: 'test',
  } as const
  stale(packet)
  h.emit({ ...packet, signature: 'invalid' })
  expect(h.receiveLxmf).not.toHaveBeenCalled()
  h.emit(packet)
  expect(h.receiveLxmf).toHaveBeenCalledTimes(1)
})

it('backs off on failed restart and recovers on the third start', async () => {
  const rns = useReticulumStore()
  h.hub.started = false
  await rns.start()
  h.start.mockRejectedValueOnce(new Error('temporary'))
  await vi.advanceTimersByTimeAsync(60_000)
  expect(rns.status).toBe('idle')
  h.hub.started = true
  await vi.advanceTimersByTimeAsync(120_000)
  expect(h.start).toHaveBeenCalledTimes(3)
  expect(rns.status).toBe('running')
})
it('times out without progress and ignores late sync events after retry', async () => {
  const rns = useReticulumStore()
  await rns.start()
  await rns.updateConfig({ propagationNode: node })
  await rns.sync()
  const request = h.sync.mock.calls[0]![0]
  await vi.advanceTimersByTimeAsync(600_000)
  h.emit({ kind: 'sync', state: 'receiving', received: 4, request })
  await vi.advanceTimersByTimeAsync(600_000)
  expect(rns.syncing).toBe(true)
  await vi.advanceTimersByTimeAsync(300_000)
  expect(rns.syncing).toBe(false)
  await rns.sync()
  h.emit({ kind: 'sync', state: 'done', received: 4, request })
  expect(rns.syncing).toBe(true)
})

it('shows the upgrade reason on automatic sync and releases the lock after a module crash', async () => {
  const rns = useReticulumStore()
  await rns.updateConfig({ propagationNode: node, syncMinutes: 5 })
  h.sync.mockRejectedValueOnce(new Error('rns_update_required'))
  await rns.start()
  await vi.advanceTimersByTimeAsync(0)
  expect(rns.syncState).toMatchObject({ state: 'failed', reason: 'rns_update_required' })
  await rns.sync()
  const request = h.sync.mock.calls[1]![0]
  h.emit({ kind: 'sync', request, state: 'receiving', received: 0 })
  h.emit({ kind: 'sync', state: 'failed', received: 0, reason: 'mesh_module_stopped' })
  expect(rns.syncing).toBe(false)
  expect(rns.syncState?.reason).toBe('mesh_module_stopped')
  await rns.sync()
  h.emit({ kind: 'sync', request, state: 'done', received: 1 })
  expect(rns.syncing).toBe(true)
  done()
  expect(rns.syncState?.state).toBe('done')
})

it('caps node restart delays at 15 minutes and resets the schedule after recovery', async () => {
  const rns = useReticulumStore()
  h.hub.started = false
  h.hub.online = false
  await rns.start()
  for (const [i, minutes] of [1, 2, 5, 10, 15, 15].entries()) {
    await vi.advanceTimersByTimeAsync(minutes * 60_000 - 1)
    expect(h.start).toHaveBeenCalledTimes(i + 1)
    await vi.advanceTimersByTimeAsync(1)
    expect(h.start).toHaveBeenCalledTimes(i + 2)
  }
  h.hub.started = true
  await rns.refreshStatus()
  await vi.advanceTimersByTimeAsync(16 * 60_000)
  expect(h.start).toHaveBeenCalledTimes(7)
  h.hub.started = false
  await rns.refreshStatus()
  await vi.advanceTimersByTimeAsync(59_999)
  expect(h.start).toHaveBeenCalledTimes(7)
  await vi.advanceTimersByTimeAsync(1)
  expect(h.start).toHaveBeenCalledTimes(8)
})

it('drops network interfaces on a pending Tor route and restarts with RNode only', async () => {
  const rns = useReticulumStore()
  const radio = {
    kind: 'rnode' as const,
    port: 'test-radio',
    frequency: 869525000,
    bandwidth: 125000,
    spreadingFactor: 8,
    codingRate: 5,
    txPower: 14,
  }
  await rns.updateConfig({
    interfaces: [
      { kind: 'auto' },
      { kind: 'tcp', host: 'hub.test', port: 4242 },
      { kind: 'modem', host: '192.168.1.2', port: 4242 },
      { kind: 'server', host: '192.168.1.3', port: 4242 },
      radio,
    ],
  })
  await rns.start()
  expect(h.start).toHaveBeenCalledOnce()
  const tor = useTorStore()
  tor.routePending = true
  expect(rns.status).toBe('stopping')
  tor.enabled = true
  tor.routePending = false
  await vi.advanceTimersByTimeAsync(0)
  expect(h.stop).toHaveBeenCalledOnce()
  expect(h.start).toHaveBeenCalledTimes(2)
  expect(h.start.mock.lastCall?.[0]).toMatchObject({ interfaces: [radio] })
  expect(rns.config.interfaces).toHaveLength(5)
  expect(rns.startedWithTor).toBe(true)
  tor.enabled = false
  await vi.advanceTimersByTimeAsync(0)
  expect(h.start).toHaveBeenCalledTimes(2)
  expect(rns.startedWithTor).toBe(true)
  await rns.stop()
  tor.enabled = true
  tor.enabled = false
  await vi.advanceTimersByTimeAsync(0)
  expect(rns.status).toBe('idle')
  await rns.start()
  expect(rns.startedWithTor).toBe(false)
  expect(h.start.mock.lastCall?.[0]).toMatchObject({
    interfaces: [{ kind: 'auto' }, { kind: 'tcp' }, { kind: 'modem' }, { kind: 'server' }, radio],
  })
})

it('relinquishes only this profile, cancels sync and keeps its delivery configuration', async () => {
  const rns = useReticulumStore()
  await rns.updateConfig({ autostart: true, propagationNode: node, syncMinutes: 5 })
  await rns.autostart()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.sync).toHaveBeenCalledOnce()
  const old = h.emit
  await rns.relinquish()
  old({ kind: 'interface', name: h.hub.name, online: true })
  old({ kind: 'sync', state: 'done', received: 1 })
  await rns.sync()
  await vi.advanceTimersByTimeAsync(900000)
  expect(h.sync).toHaveBeenCalledOnce()
  expect(rns.syncState).toBeNull()
  expect(vi.getTimerCount()).toBe(0)
  await rns.reset()
  await rns.autostart()
  expect(h.start).toHaveBeenCalledOnce()
  expect(rns.config).toMatchObject({ autostart: false, propagationNode: node, syncMinutes: 5 })
  await rns.start()
  expect(h.start).toHaveBeenCalledTimes(2)
})

it('reports failed persistence and native stop separately, allows retry while idle', async () => {
  const rns = useReticulumStore()
  await rns.updateConfig({ autostart: true })
  await rns.start()
  const save = vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
    throw new Error('quota')
  })
  h.stop.mockRejectedValueOnce(new Error('timeout'))
  try {
    await rns.relinquish()
    expect(rns.unsaved).toBe(true)
    expect(rns.stopFailed).toBe(true)
    expect(await rns.start()).toBe('rns_stop_failed')
    expect(h.start).toHaveBeenCalledOnce()
    await rns.relinquish()
    expect(rns.unsaved).toBe(false)
    expect(rns.stopFailed).toBe(false)
    expect(h.stop).toHaveBeenCalledTimes(2)
    await rns.reset()
    await rns.autostart()
    expect(rns.status).toBe('idle')
  } finally {
    save.mockRestore()
  }
})

it('does not start a queued client after an unconfirmed native stop', async () => {
  const rns = useReticulumStore()
  await rns.start()
  h.stop.mockRejectedValueOnce(new Error('offline'))
  const stopping = rns.stop()
  const next = rns.start()
  await stopping
  expect(await next).toBe('rns_stop_failed')
  expect(rns.status).toBe('idle')
  expect(rns.stopFailed).toBe(true)
  expect(h.start).toHaveBeenCalledOnce()
  await rns.stop()
  expect(rns.stopFailed).toBe(false)
})

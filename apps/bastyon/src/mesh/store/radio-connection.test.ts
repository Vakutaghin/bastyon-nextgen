import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MeshTarget } from '../radio/open-link'
import { useRadioConnection } from './radio-connection'

const auth = vi.hoisted(() => ({ address: 'account-a' }))
vi.mock('@/blockchain', () => ({ useAuthStore: () => auth }))
vi.mock('./mesh-chat-store', () => ({ useMeshChatStore: () => ({ ensureLoaded: async () => {} }) }))

function session() {
  let closed: (reason: string | null) => void = () => {}
  return {
    isClosed: false,
    on(_event: 'closed', cb: typeof closed) {
      closed = cb
    },
    start: vi.fn(async () => {}),
    close: vi.fn(async () => {
      closed(null)
    }),
    drop: () => closed('device_lost'),
  }
}

function setup() {
  const open = vi.fn(async (_to: MeshTarget) => session())
  const radio = useRadioConnection({
    network: 'meshcore',
    identity: () => 'test-key',
    open,
    wire: vi.fn(),
    ready: vi.fn(),
    idle: vi.fn(),
  })
  return { open, radio }
}

const targets: MeshTarget[] = [
  { transport: 'serial', path: 'usb-test' },
  { transport: 'ble', id: 'ble-test' },
  { transport: 'tcp', host: 'radio.test', port: 4242 },
]

beforeEach(() => {
  localStorage.clear()
  auth.address = 'account-a'
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('radio lifetime', () => {
  it('respects explicit opt-out after disconnect and a fresh application start', async () => {
    const { radio } = setup()
    await radio.connect(targets[1]!)
    radio.autoConnect.value = true
    await radio.disconnect()
    radio.autoConnect.value = false
    const next = setup()
    await next.radio.autostart()
    expect(next.open).not.toHaveBeenCalled()
    expect(next.radio.lastDevice.value).toEqual(targets[1])
  })

  it.each(targets)(
    'maintains one retry chain over $transport even when start emits closed and throws',
    async (to) => {
      const { radio, open } = setup()
      await radio.connect(to)
      const first = radio.session.value!
      const broken = session()
      broken.start.mockImplementationOnce(async () => {
        broken.drop()
        throw new Error('device_lost')
      })
      open.mockResolvedValueOnce(broken)
      first.drop()
      first.drop()
      await vi.advanceTimersByTimeAsync(1999)
      expect(open).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(open).toHaveBeenCalledTimes(2)
      expect(vi.getTimerCount()).toBe(1)
      await vi.advanceTimersByTimeAsync(4999)
      expect(open).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(1)
      expect(open).toHaveBeenCalledTimes(3)
      expect(open).toHaveBeenLastCalledWith(to)
      expect(radio.status.value).toBe('connected')
      expect(vi.getTimerCount()).toBe(0)
      radio.session.value!.drop()
      await radio.disconnect()
      await vi.advanceTimersByTimeAsync(120_000)
      expect(open).toHaveBeenCalledTimes(3)
    }
  )

  it.each(targets)(
    'stops after four failed retries on $transport and permits manual recovery',
    async (to) => {
      const { open, radio } = setup()
      await radio.connect(to)
      const error = to.transport === 'serial' ? 'port_busy' : 'device_lost'
      for (let n = 0; n < 4; n++) open.mockRejectedValueOnce(new Error(error))
      radio.session.value!.drop()
      for (const [i, seconds] of [2, 5, 15, 30].entries()) {
        await vi.advanceTimersByTimeAsync(seconds * 1000 - 1)
        expect(open).toHaveBeenCalledTimes(i + 1)
        expect(radio.status.value).toBe('reconnecting')
        await vi.advanceTimersByTimeAsync(1)
        expect(open).toHaveBeenCalledTimes(i + 2)
        expect(radio.error.value).toBe(i === 3 ? 'device_lost' : error)
      }
      await vi.advanceTimersByTimeAsync(120_000)
      expect(open).toHaveBeenCalledTimes(5)
      expect(radio.status.value).toBe('idle')
      expect(await radio.connect(to)).toBeNull()
      expect(radio.status.value).toBe('connected')
      await radio.disconnect()
    }
  )

  it('waits for a cancelled native open to release the link before opening another', async () => {
    const { open, radio } = setup()
    const stale = session()
    let resolve!: (value: typeof stale) => void
    open.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r
        })
    )
    const first = radio.connect(targets[0]!)
    await vi.advanceTimersByTimeAsync(0)
    const next = radio.connect(targets[1]!)
    await vi.advanceTimersByTimeAsync(0)
    expect(open).toHaveBeenCalledTimes(1)
    resolve(stale)
    expect(await first).toBe('cancelled')
    expect(await next).toBeNull()
    expect(stale.start).not.toHaveBeenCalled()
    expect(stale.close).toHaveBeenCalledTimes(1)
    expect(radio.lastDevice.value).toEqual(targets[1])
  })

  it('only starts the selected device for the same account and cancels retries on reset', async () => {
    const { radio, open } = setup()
    await radio.connect(targets[0]!)
    await radio.disconnect()
    await radio.autostart()
    expect(open).toHaveBeenCalledTimes(1)
    await radio.connect(targets[0]!)
    radio.autoConnect.value = true
    await radio.resetConnection()
    await radio.autostart()
    expect(open).toHaveBeenCalledTimes(3)
    radio.session.value!.drop()
    await radio.resetConnection()
    auth.address = 'account-b'
    await radio.autostart()
    await vi.advanceTimersByTimeAsync(90_000)
    expect(open).toHaveBeenCalledTimes(3)
    auth.address = 'account-a'
    await radio.connect(targets[1]!)
    expect(radio.autoConnect.value).toBe(false)
    await radio.resetConnection()
    await radio.autostart()
    expect(open).toHaveBeenCalledTimes(4)
  })

  it.each([
    ['ble_unavailable', targets[1]!],
    ['port_permission', targets[0]!],
  ] as const)('does not loop when denied %s', async (code, target) => {
    const { radio, open } = setup()
    await radio.connect(target)
    radio.session.value!.drop()
    open.mockRejectedValueOnce(new Error(code))
    await vi.advanceTimersByTimeAsync(120_000)
    expect(open).toHaveBeenCalledTimes(2)
    expect(radio.error.value).toBe(code)
    expect(radio.status.value).toBe('idle')
  })
})

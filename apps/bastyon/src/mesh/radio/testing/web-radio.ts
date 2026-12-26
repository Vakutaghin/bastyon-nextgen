// Browser experiment only. Keep out of platform.ts: a saved native device id
// must never open a browser chooser or grant access on startup.
import { NUS_SERVICE } from '../../meshcore/constants'
import { BLE_SERVICE } from '../../meshtastic/constants'
import { RadioError, type ByteLink, type CloseReason, type GattLink } from '../types'

export interface WebPort extends EventTarget {
  readable: ReadableStream<Uint8Array> | null
  writable: WritableStream<Uint8Array> | null
  open(options: { baudRate: number }): Promise<void>
  close(): Promise<void>
}

export interface Characteristic extends EventTarget {
  value: DataView | null
  startNotifications(): Promise<unknown>
  readValue(): Promise<DataView>
  writeValueWithResponse(bytes: Uint8Array): Promise<void>
  writeValueWithoutResponse(bytes: Uint8Array): Promise<void>
}

interface Service {
  getCharacteristic(id: string): Promise<Characteristic>
}

export interface WebDevice extends EventTarget {
  id: string
  name?: string
  gatt?: {
    connected: boolean
    connect(): Promise<unknown>
    disconnect(): void
    getPrimaryService(uuid: string): Promise<Service>
  }
}

export interface BrowserRadio {
  serial?: {
    requestPort(): Promise<WebPort>
    getPorts(): Promise<WebPort[]>
  }
  bluetooth?: {
    requestDevice(options: { filters: { services: string[] }[] }): Promise<WebDevice>
    getDevices?(): Promise<WebDevice[]>
  }
}

function api(): BrowserRadio {
  return navigator as BrowserRadio
}

export function capabilities() {
  const { serial, bluetooth } = api()
  return {
    serial: globalThis.isSecureContext === true && !!serial?.requestPort && !!serial.getPorts,
    ble: globalThis.isSecureContext === true && !!bluetooth?.requestDevice,
    tcp: false,
  }
}

async function choose<T>(request: () => Promise<T>): Promise<T> {
  if (document.hidden || !navigator.userActivation?.isActive)
    throw new RadioError('activation_required')
  try {
    // This call must stay synchronous with the button click.
    return await request()
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError')
      throw new RadioError('cancelled')
    throw new RadioError('permission_denied')
  }
}

// A visibility change is only a chance to revalidate an existing grant.
// A revoked grant or unreadable permission list always requires a fresh click.
function lifetime(
  target: EventTarget,
  event: string,
  allowed: () => Promise<boolean | undefined>,
  release: () => Promise<void>
) {
  let closing: Promise<void> | undefined
  let reason: CloseReason = null
  const listeners = new Set<(cause: CloseReason) => void>()
  function finish(cause: CloseReason) {
    if (closing) return closing
    reason = cause
    target.removeEventListener(event, lost)
    document.removeEventListener('visibilitychange', resume)
    closing = Promise.resolve().then(release)
    if (cause) for (const cb of listeners) cb(cause)
    listeners.clear()
    return closing
  }
  function lost() {
    void finish('device_lost').catch(() => {})
  }
  async function resume() {
    if (document.hidden) return
    const grant = await allowed().catch(() => undefined)
    if (!grant) {
      await finish(grant === false ? 'permission_revoked' : 'permission_unverified').catch(() => {})
    }
  }
  document.addEventListener('visibilitychange', resume)
  target.addEventListener(event, lost)
  return {
    lost,
    get closed() {
      return !!closing
    },
    check() {
      if (closing) throw new RadioError('link_not_found')
    },
    onClose(cb: (cause: CloseReason) => void) {
      if (reason) cb(reason)
      else if (!closing) listeners.add(cb)
      return () => listeners.delete(cb)
    },
    close: () => finish(null),
  }
}

export async function requestSerial(baudRate: number): Promise<ByteLink> {
  const { serial } = api()
  if (!serial || !capabilities().serial) throw new RadioError('unsupported')
  const port = await choose(() => serial.requestPort())
  try {
    await port.open({ baudRate })
  } catch {
    throw new RadioError('open_failed')
  }
  if (!port.readable || !port.writable || port.readable.locked || port.writable.locked) {
    await port.close().catch(() => {})
    throw new RadioError('open_failed')
  }
  const reader = port.readable.getReader()
  const writer = port.writable.getWriter()
  const listeners = new Set<(bytes: Uint8Array) => void>()
  const life = lifetime(
    port,
    'disconnect',
    async () => (await serial.getPorts()).includes(port),
    async () => {
      listeners.clear()
      await Promise.allSettled([reader.cancel(), writer.abort()])
      reader.releaseLock()
      writer.releaseLock()
      await port.close()
    }
  )
  async function pump() {
    while (!life.closed) {
      const { value, done } = await reader.read()
      if (life.closed) return
      if (done) return life.lost()
      for (const cb of listeners) cb(value)
    }
  }
  let started = false
  return {
    kind: 'serial',
    label: 'Web Serial',
    async write(bytes) {
      life.check()
      try {
        await writer.write(bytes.slice())
      } catch {
        life.lost()
        throw new RadioError('write_failed')
      }
    },
    onData(cb) {
      life.check()
      listeners.add(cb)
      if (!started) {
        started = true
        void pump().catch(life.lost)
      }
      return () => listeners.delete(cb)
    },
    onClose: life.onClose,
    close: life.close,
  }
}

function copy(view: DataView) {
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice()
}

export async function requestBluetooth(
  uuid: typeof NUS_SERVICE | typeof BLE_SERVICE
): Promise<GattLink> {
  const { bluetooth } = api()
  if (!bluetooth || !capabilities().ble) throw new RadioError('unsupported')
  const device = await choose(() => bluetooth.requestDevice({ filters: [{ services: [uuid] }] }))
  const { gatt } = device
  if (!gatt) throw new RadioError('ble_unavailable')
  const cleanup = new Set<() => void>()
  const life = lifetime(
    device,
    'gattserverdisconnected',
    async () => (await bluetooth.getDevices?.())?.some((d) => d.id === device.id),
    async () => {
      for (const remove of cleanup) remove()
      gatt.disconnect()
    }
  )
  let service: Service
  try {
    await gatt.connect()
    // A late connection can finish after revocation already ran disconnect().
    if (life.closed && gatt.connected) gatt.disconnect()
    life.check()
    service = await gatt.getPrimaryService(uuid)
    life.check()
  } catch {
    await life.close()
    throw new RadioError('ble_connect_failed')
  }

  // Web Bluetooth can reject concurrent operations on the same GATT server.
  let tail = Promise.resolve()
  function run<T>(id: string, operation: (c: Characteristic) => Promise<T>) {
    const next = tail.then(async () => {
      life.check()
      try {
        const c = await service.getCharacteristic(id)
        life.check()
        const result = await operation(c)
        life.check()
        return result
      } catch {
        life.lost()
        throw new RadioError('ble_io_failed')
      }
    })
    tail = next.then(
      () => {},
      () => {}
    )
    return next
  }
  return {
    kind: 'ble',
    label: device.name || 'Web Bluetooth',
    read: (id) => run(id, async (c) => copy(await c.readValue())),
    write(id, bytes, response = true) {
      const value = bytes.slice()
      return run(id, (c) =>
        response ? c.writeValueWithResponse(value) : c.writeValueWithoutResponse(value)
      )
    },
    subscribe: (id, cb) =>
      run(id, async (c) => {
        const changed = () => {
          if (c.value && !life.closed) cb(copy(c.value))
        }
        const remove = () => {
          cleanup.delete(remove)
          c.removeEventListener('characteristicvaluechanged', changed)
        }
        c.addEventListener('characteristicvaluechanged', changed)
        cleanup.add(remove)
        await c.startNotifications()
        return remove
      }),
    onClose: life.onClose,
    close: life.close,
  }
}

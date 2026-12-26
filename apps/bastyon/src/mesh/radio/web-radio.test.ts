import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_BAUD, NUS_SERVICE, NUS_TX } from '../meshcore/constants'
import { frameLinkFromGatt, frameLinkFromStream } from '../meshcore/framing'
import { MeshCoreSession } from '../meshcore/session'
import { FakeCompanion } from '../meshcore/testing/fake-companion'
import { BLE_FROM_NUM, BLE_SERVICE } from '../meshtastic/constants'
import { packetLinkFromGatt, packetLinkFromStream } from '../meshtastic/framing'
import { MeshtasticSession } from '../meshtastic/session'
import { FakeMeshAir, FakeMeshtasticDevice } from '../meshtastic/testing/fake-device'
import { bleRadio, streamRadio } from './testing/fault-link'
import {
  capabilities,
  requestBluetooth,
  requestSerial,
  type BrowserRadio,
  type Characteristic,
  type WebDevice,
  type WebPort,
} from './testing/web-radio'
import type { ByteLink, GattLink } from './types'
import { radioPlatform } from './platform'

function serialFixture(link?: ByteLink) {
  let stream!: ReadableStreamDefaultController<Uint8Array>
  const readable = new ReadableStream<Uint8Array>({
    start(controller) {
      stream = controller
      link?.onData((chunk) => controller.enqueue(chunk))
    },
  })
  const write = vi.fn(async (data: Uint8Array) => link?.write(data))
  const writable = new WritableStream<Uint8Array>({ write })
  const port = Object.assign(new EventTarget(), {
    readable,
    writable,
    open: vi.fn(async () => {}),
    close: vi.fn(async () => link?.close()),
  }) satisfies WebPort
  return {
    port,
    write,
    end: () => stream.close(),
    serial: {
      requestPort: vi.fn(async () => port),
      getPorts: vi.fn(async (): Promise<WebPort[]> => [port]),
    },
  }
}

function view(data: Uint8Array) {
  const padded = new Uint8Array(data.length + 2)
  padded.set(data, 1)
  return new DataView(padded.buffer, 1, data.length)
}

function bluetoothFixture(link?: GattLink) {
  const chars = new Map<string, Characteristic>()
  function notify(id: string, bytes: Uint8Array) {
    const c = chars.get(id)!
    c.value = view(bytes)
    c.dispatchEvent(new Event('characteristicvaluechanged'))
  }
  const service = {
    async getCharacteristic(id: string) {
      if (!chars.has(id)) {
        chars.set(
          id,
          Object.assign(new EventTarget(), {
            value: null,
            startNotifications: async () => link?.subscribe(id, (bytes) => notify(id, bytes)),
            writeValueWithResponse: async (bytes: Uint8Array) => link?.write(id, bytes, true),
            writeValueWithoutResponse: async (bytes: Uint8Array) => link?.write(id, bytes, false),
            readValue: async () => view((await link?.read(id)) ?? new Uint8Array()),
          })
        )
      }
      return chars.get(id)!
    },
  }
  const gatt = {
    connected: true,
    connect: vi.fn(async () => {}),
    disconnect: vi.fn(() => {
      gatt.connected = false
      void link?.close()
    }),
    getPrimaryService: vi.fn(async () => service),
  }
  const device = Object.assign(new EventTarget(), { id: 'mock-radio', gatt }) satisfies WebDevice
  return {
    device,
    notify,
    gatt,
    bluetooth: {
      requestDevice: vi.fn(async () => device),
      getDevices: vi.fn(async (): Promise<WebDevice[]> => [device]),
    },
  }
}

function browser(api: BrowserRadio, active = true) {
  vi.stubGlobal('navigator', { ...api, userActivation: { isActive: active } })
}

function show(hidden: boolean) {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden)
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.stubGlobal('isSecureContext', true)
  show(false)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('keeps native routing unchanged and never opens a chooser in an unsafe or inactive page', async () => {
  const { serial } = serialFixture()
  const { bluetooth } = bluetoothFixture()
  browser({})
  expect(capabilities()).toEqual({ serial: false, ble: false, tcp: false })
  await expect(requestSerial(DEFAULT_BAUD)).rejects.toMatchObject({ code: 'unsupported' })
  await expect(requestBluetooth(BLE_SERVICE)).rejects.toMatchObject({ code: 'unsupported' })
  browser({ serial, bluetooth })
  expect(radioPlatform()).toBeNull()
  vi.stubGlobal('isSecureContext', false)
  expect(capabilities()).toEqual({ serial: false, ble: false, tcp: false })
  await expect(requestSerial(DEFAULT_BAUD)).rejects.toMatchObject({ code: 'unsupported' })
  await expect(requestBluetooth(BLE_SERVICE)).rejects.toMatchObject({ code: 'unsupported' })
  vi.stubGlobal('isSecureContext', true)
  for (const active of [false, true]) {
    browser({ serial, bluetooth }, active)
    show(active)
    await expect(requestSerial(DEFAULT_BAUD)).rejects.toMatchObject({ code: 'activation_required' })
    await expect(requestBluetooth(BLE_SERVICE)).rejects.toMatchObject({
      code: 'activation_required',
    })
  }
  expect(serial.requestPort).not.toHaveBeenCalled()
  expect(bluetooth.requestDevice).not.toHaveBeenCalled()
})

it.each([
  ['NotFoundError', 'cancelled'],
  ['SecurityError', 'permission_denied'],
  ['NotAllowedError', 'permission_denied'],
])('handles %s without retrying', async (name, code) => {
  const { serial, port } = serialFixture()
  const { bluetooth, gatt } = bluetoothFixture()
  browser({ serial, bluetooth })
  serial.requestPort.mockRejectedValueOnce(new DOMException('', name))
  bluetooth.requestDevice.mockRejectedValueOnce(new DOMException('', name))
  await expect(requestSerial(DEFAULT_BAUD)).rejects.toMatchObject({ code })
  await expect(requestBluetooth(NUS_SERVICE)).rejects.toMatchObject({ code })
  show(true)
  show(false)
  expect(serial.requestPort).toHaveBeenCalledOnce()
  expect(bluetooth.requestDevice).toHaveBeenCalledOnce()
  expect(port.open).not.toHaveBeenCalled()
  expect(gatt.connect).not.toHaveBeenCalled()
})

for (const medium of ['serial', 'ble'] as const) {
  it.each(['meshcore', 'meshtastic'])(
    'starts %s through the shared framing over ' + medium,
    async (network) => {
      const core = network === 'meshcore'
      const radio = core
        ? new FakeCompanion(null, { name: 'Test' })
        : new FakeMeshtasticDevice(new FakeMeshAir(), { longName: 'Test' })
      const device = radio.connect()
      const { serial, port } = serialFixture(
        medium === 'serial' ? streamRadio(device, 'serial') : undefined
      )
      const { bluetooth, gatt } = bluetoothFixture(
        medium === 'ble' ? bleRadio(device).link : undefined
      )
      browser(medium === 'ble' ? { bluetooth } : { serial })
      expect(capabilities()).toEqual({
        serial: medium === 'serial',
        ble: medium === 'ble',
        tcp: false,
      })
      const service = core ? NUS_SERVICE : BLE_SERVICE
      const open = medium === 'serial' ? requestSerial(DEFAULT_BAUD) : requestBluetooth(service)
      if (medium === 'serial') expect(serial.requestPort).toHaveBeenCalledOnce()
      else
        expect(bluetooth.requestDevice).toHaveBeenCalledWith({ filters: [{ services: [service] }] })
      const raw = await open
      const session = core
        ? MeshCoreSession.create(
            raw.kind === 'ble' ? await frameLinkFromGatt(raw) : frameLinkFromStream(raw)
          )
        : MeshtasticSession.create(
            raw.kind === 'ble' ? await packetLinkFromGatt(raw) : packetLinkFromStream(raw),
            { setClock: false }
          )
      try {
        await session.start()
        expect(session.isClosed).toBe(false)
      } finally {
        await session.close()
      }
      if (medium === 'serial') {
        expect(port.open).toHaveBeenCalledWith({ baudRate: 115200 })
        expect(port.readable.locked || port.writable.locked).toBe(false)
        expect(port.close).toHaveBeenCalledOnce()
      } else {
        expect(gatt.getPrimaryService).toHaveBeenCalledWith(service)
        expect(gatt.disconnect).toHaveBeenCalledOnce()
      }
    }
  )
}

it('revalidates both grants on return, revokes independently and never reopens a closed link', async () => {
  const { serial, port } = serialFixture()
  const { bluetooth, gatt, notify } = bluetoothFixture()
  browser({ serial, bluetooth })
  const usb = await requestSerial(DEFAULT_BAUD)
  const ble = await requestBluetooth(NUS_SERVICE)
  const usbLost = vi.fn(),
    bleLost = vi.fn(),
    data = vi.fn()
  usb.onClose(usbLost)
  ble.onClose(bleLost)
  await ble.subscribe(NUS_TX, data)
  show(true)
  expect(serial.getPorts).not.toHaveBeenCalled()
  expect(bluetooth.getDevices).not.toHaveBeenCalled()
  serial.getPorts.mockResolvedValueOnce([])
  show(false)
  await vi.waitFor(() => expect(port.close).toHaveBeenCalledOnce())
  expect(usbLost).toHaveBeenCalledWith('permission_revoked')
  await expect(usb.write(Uint8Array.of(1))).rejects.toMatchObject({ code: 'link_not_found' })
  expect(bleLost).not.toHaveBeenCalled()
  notify(NUS_TX, Uint8Array.of(2))
  expect(data).toHaveBeenCalledWith(Uint8Array.of(2))
  bluetooth.getDevices.mockResolvedValueOnce([])
  show(true)
  show(false)
  await vi.waitFor(() => expect(gatt.disconnect).toHaveBeenCalledOnce())
  expect(bleLost).toHaveBeenCalledWith('permission_revoked')
  notify(NUS_TX, Uint8Array.of(3))
  expect(data).toHaveBeenCalledOnce()
  port.dispatchEvent(new Event('disconnect'))
  show(false)
  expect(usbLost).toHaveBeenCalledOnce()
  expect(serial.getPorts).toHaveBeenCalledOnce()
  expect(bluetooth.getDevices).toHaveBeenCalledTimes(2)
  expect(serial.requestPort).toHaveBeenCalledOnce()
  expect(bluetooth.requestDevice).toHaveBeenCalledOnce()
})

it('closes once after EOF or disconnect while an explicit stop stays silent', async () => {
  const { serial, port, end } = serialFixture()
  const { bluetooth, gatt, device } = bluetoothFixture()
  browser({ serial, bluetooth })
  const usb = await requestSerial(DEFAULT_BAUD)
  const ble = await requestBluetooth(BLE_SERVICE)
  const gone = vi.fn()
  usb.onClose(gone)
  ble.onClose(gone)
  usb.onData(vi.fn())
  await ble.close()
  device.dispatchEvent(new Event('gattserverdisconnected'))
  show(false)
  expect(bluetooth.getDevices).not.toHaveBeenCalled()
  expect(gone).not.toHaveBeenCalled()
  expect(gatt.disconnect).toHaveBeenCalledOnce()
  await usb.write(Uint8Array.of(1))
  end()
  await vi.waitFor(() => expect(gone).toHaveBeenCalledWith('device_lost'))
  port.dispatchEvent(new Event('disconnect'))
  await usb.close()
  expect(port.close).toHaveBeenCalledOnce()
  expect(gone).toHaveBeenCalledOnce()
})

it('requires another click if the browser cannot check the Bluetooth grant', async () => {
  const { bluetooth, device, notify } = bluetoothFixture()
  browser({ bluetooth: { requestDevice: bluetooth.requestDevice } })
  const ble = await requestBluetooth(BLE_SERVICE)
  const gone = vi.fn(),
    data = vi.fn()
  ble.onClose(gone)
  const remove = await ble.subscribe(BLE_FROM_NUM, data)
  remove()
  notify(BLE_FROM_NUM, Uint8Array.of(1))
  expect(data).not.toHaveBeenCalled()
  show(true)
  show(false)
  await vi.waitFor(() => expect(gone).toHaveBeenCalledWith('permission_unverified'))
  device.dispatchEvent(new Event('gattserverdisconnected'))
  expect(gone).toHaveBeenCalledOnce()
  expect(bluetooth.requestDevice).toHaveBeenCalledOnce()
})

it('releases a pending connection that succeeds after revocation', async () => {
  const { bluetooth, gatt } = bluetoothFixture()
  browser({ bluetooth })
  let connect!: () => void
  gatt.connected = false
  gatt.connect.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        connect = () => {
          gatt.connected = true
          resolve()
        }
      })
  )
  const opening = requestBluetooth(BLE_SERVICE)
  await vi.waitFor(() => expect(gatt.connect).toHaveBeenCalledOnce())
  bluetooth.getDevices.mockResolvedValueOnce([])
  show(true)
  show(false)
  await vi.waitFor(() => expect(gatt.disconnect).toHaveBeenCalledOnce())
  connect()
  await expect(opening).rejects.toMatchObject({ code: 'ble_connect_failed' })
  expect(gatt.connected).toBe(false)
  expect(gatt.getPrimaryService).not.toHaveBeenCalled()
})

it('cleans up a failed service lookup and handles a fresh Bluetooth disconnect once', async () => {
  const first = bluetoothFixture()
  browser(first)
  first.gatt.getPrimaryService.mockRejectedValueOnce(new DOMException('', 'NotFoundError'))
  await expect(requestBluetooth(NUS_SERVICE)).rejects.toMatchObject({ code: 'ble_connect_failed' })
  expect(first.gatt.disconnect).toHaveBeenCalledOnce()
  const second = bluetoothFixture()
  browser(second)
  const ble = await requestBluetooth(NUS_SERVICE)
  const gone = vi.fn()
  ble.onClose(gone)
  second.device.dispatchEvent(new Event('gattserverdisconnected'))
  await ble.close()
  show(false)
  expect(gone).toHaveBeenCalledExactlyOnceWith('device_lost')
  expect(second.gatt.disconnect).toHaveBeenCalledOnce()
  expect(second.bluetooth.getDevices).not.toHaveBeenCalled()
})

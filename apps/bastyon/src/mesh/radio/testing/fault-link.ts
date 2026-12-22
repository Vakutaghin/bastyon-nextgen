// Put either in-memory firmware behind the production stream or GATT framing.
import {
  APP_TO_RADIO,
  RADIO_TO_APP,
  StreamDeframer as CoreReader,
  encodeStreamFrame,
  type FrameLink,
} from '../../meshcore/framing'
import {
  StreamDeframer as MtReader,
  encodeStreamPacket,
  type PacketLink,
} from '../../meshtastic/framing'
import type { ByteLink, GattLink } from '../types'

type Device = FrameLink | PacketLink
type Receive = (packet: Uint8Array) => void

export function streamRadio(
  device: Device,
  kind: ByteLink['kind'],
  truncate?: () => void
): ByteLink {
  const reader = 'onFrame' in device ? new CoreReader(APP_TO_RADIO) : new MtReader()
  return {
    kind,
    label: 'fixture',
    async write(bytes) {
      const parsed = reader.push(bytes)
      for (const packet of Array.isArray(parsed) ? parsed : parsed.packets)
        await device.send(packet)
    },
    onData(cb) {
      const receive: Receive = (packet) => {
        const bytes =
          'onFrame' in device ? encodeStreamFrame(packet, RADIO_TO_APP) : encodeStreamPacket(packet)
        cb(bytes.slice(0, 1))
        cb(bytes.slice(1, -1))
        if (truncate) truncate()
        else cb(bytes.slice(-1))
      }
      return 'onFrame' in device ? device.onFrame(receive) : device.onPacket(receive)
    },
    onClose: device.onClose,
    close: device.close,
  }
}

export function bleRadio(device: Device, requestPin?: () => Promise<void>) {
  const queue: Uint8Array[] = []
  let reads = 0
  let reading = false
  const link: GattLink = {
    kind: 'ble',
    label: 'fixture',
    async subscribe(_, cb) {
      await requestPin?.()
      if ('onFrame' in device) return device.onFrame(cb)
      // The post-write read must drain the snapshot even if notifications are lost.
      return device.onPacket((packet) => queue.push(packet))
    },
    async write(_, bytes) {
      await device.send(bytes)
    },
    async read() {
      if (reading) throw new Error('overlapping GATT reads')
      reading = true
      await Promise.resolve()
      reads++
      reading = false
      return queue.shift() ?? new Uint8Array()
    },
    onClose: device.onClose,
    close: device.close,
  }
  return { link, reads: () => reads }
}

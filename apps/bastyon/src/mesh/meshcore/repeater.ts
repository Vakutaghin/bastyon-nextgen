import { ByteReader, concat, fromHex, toHex, u32le, utf8 } from '../bytes'
import { CMD, PUSH, TXT_TYPE } from './constants'
import { decodeLoginResult, encode, type McSent } from './codec'
import { MeshCoreError, type MeshCoreClient } from './client'

export type Probe = 'status' | 'sensors' | 'trace' | 'version'
export type Access = { key: string; admin: boolean; level: number; until: number }
export type Reading = { label: string; value: number | string; unit?: string; channel?: number }
export const accessMs = 5 * 60_000

export function supported(protocol: number, action: Probe, access: Access) {
  if (protocol < 3) return false
  if (action === 'version') return access.admin
  if (action === 'trace') return protocol >= 10
  if (action === 'sensors') return protocol >= 7 && access.level >= 1
  return true
}

function invalid(): never {
  throw new MeshCoreError('bad_frame')
}

// examples/simple_repeater/MyMesh.h RepeaterStats, LE. Older senders omit the tail.
export function statusReadings(bytes: Uint8Array): Reading[] {
  const r = new ByteReader(bytes)
  const signed = () => (r.u16() << 16) >> 16
  const fields: Reading[] = [
    { label: 'battery', value: r.u16() / 1000, unit: 'V' },
    { label: 'queue', value: r.u16() },
    { label: 'noise', value: signed(), unit: 'dBm' },
    { label: 'RSSI', value: signed(), unit: 'dBm' },
    { label: 'RX', value: r.u32() },
    { label: 'TX', value: r.u32() },
    { label: 'airtime', value: r.u32(), unit: 's' },
    { label: 'uptime', value: r.u32(), unit: 's' },
  ]
  if (r.remaining >= 20) {
    r.skip(18)
    fields.push({ label: 'SNR', value: signed() / 4, unit: 'dB' })
  }
  return fields
}

// Cayenne LPP, big endian. Skip known unrelated types, including GPS, without displaying them.
const sensors: Record<number, [string, string, number, number, boolean]> = {
  2: ['analog', '', 2, 100, true],
  100: ['', '', 4, 1, false],
  103: ['temperature', '°C', 2, 10, true],
  104: ['humidity', '%', 1, 2, false],
  115: ['pressure', 'hPa', 2, 10, false],
  116: ['voltage', 'V', 2, 100, false],
  117: ['current', 'A', 2, 1000, false],
  118: ['', '', 4, 1, false],
  120: ['', '', 1, 1, false],
  121: ['', '', 2, 1, false],
  125: ['', '', 2, 1, false],
  130: ['', '', 4, 1, false],
  131: ['', '', 4, 1, false],
  132: ['', '', 2, 1, false],
  133: ['', '', 4, 1, false],
  135: ['', '', 3, 1, false],
  142: ['', '', 1, 1, false],
  128: ['power', 'W', 2, 1, false],
  136: ['', '', 9, 1, false],
  113: ['', '', 6, 1, false],
  134: ['', '', 6, 1, false],
  0: ['', '', 1, 1, false],
  1: ['', '', 1, 1, false],
  101: ['lux', 'lx', 2, 1, false],
  102: ['', '', 1, 1, false],
}
export function sensorReadings(bytes: Uint8Array): Reading[] {
  const r = new ByteReader(bytes)
  const values: Reading[] = []
  while (r.remaining) {
    const channel = r.u8(),
      code = r.u8()
    const spec = sensors[code]
    if (!spec) {
      values.push({ label: 'unsupported', value: code, channel })
      break
    }
    const [label, unit, length, scale, signed] = spec
    if (!label) {
      r.skip(length)
      continue
    }
    const raw = r.bytesN(length)
    const view = new DataView(raw.buffer, raw.byteOffset, length)
    const n = length === 1 ? raw[0]! : signed ? view.getInt16(0) : view.getUint16(0)
    values.push({ label, channel, value: n / scale, unit })
  }
  return values
}

export function probe(action: Probe, key: string, via: string[]) {
  const address = fromHex(key)
  if (action === 'version') {
    const frame = encode.sendText(key, 'ver', 0, 0)
    frame[1] = TXT_TYPE.CLI_DATA
    return {
      frame,
      match: (f: Uint8Array) =>
        f[0] === TXT_TYPE.CLI_DATA && toHex(f.slice(1, 7)) === key.slice(0, 12),
      decode: (f: Uint8Array) => [
        { label: 'version', value: new TextDecoder().decode(f.slice(7)) },
      ],
    }
  }
  if (action === 'trace') {
    // Trace uses power-of-two hash width. Include the target, then retrace the known hops.
    const width = via[0]?.length === 2 ? 1 : 2
    if (
      via.some((p) => p.length !== width * 2) ||
      (via.length * 2 + 1) * (width + 1) + 13 > 176 ||
      via.length * 2 + 1 > 63
    )
      throw new MeshCoreError('disabled')
    const path = [...via, key.slice(0, width * 2), ...via.slice().reverse()].join('')
    const hashes = fromHex(path)
    const tag = crypto.getRandomValues(new Uint8Array(4))
    const frame = concat(
      new Uint8Array([CMD.SEND_TRACE_PATH]),
      tag,
      u32le(0),
      new Uint8Array([width - 1]),
      hashes
    )
    return {
      frame,
      match: (f: Uint8Array) => f[0] === PUSH.TRACE && toHex(f.slice(4, 8)) === toHex(tag),
      decode: (f: Uint8Array) => {
        const r = new ByteReader(f)
        r.skip(2)
        if (r.u8() !== hashes.length || r.u8() !== width - 1) invalid()
        r.skip(8)
        if (toHex(r.bytesN(hashes.length)) !== path || r.remaining !== hashes.length / width + 1)
          invalid()
        return Array.from({ length: r.remaining }, (_, i) => ({
          label: 'SNR',
          channel: i + 1,
          value: r.i8() / 4,
          unit: 'dB',
        }))
      },
    }
  }
  const status = action === 'status'
  return {
    frame: concat(
      new Uint8Array(status ? [CMD.SEND_STATUS_REQ] : [CMD.SEND_TELEMETRY_REQ, 0, 0, 0]),
      address
    ),
    match: (f: Uint8Array) =>
      f[0] === (status ? PUSH.STATUS : PUSH.TELEMETRY) && toHex(f.slice(2, 8)) === key.slice(0, 12),
    decode: (f: Uint8Array) => (status ? statusReadings(f.slice(8)) : sensorReadings(f.slice(8))),
  }
}

// Radio has one pending request slot shared with room login. RESP_SENT is only
// an estimate, never a successful response. Subscribe before writing.
export class RemoteRequests {
  private busy = false
  private cancel?: () => void
  constructor(
    private client: MeshCoreClient,
    private minWait: number
  ) {}
  stop() {
    this.cancel?.()
  }
  private async exchange(
    frame: Uint8Array,
    match: (f: Uint8Array) => boolean,
    allowed: () => boolean
  ) {
    if (this.busy) throw new MeshCoreError('rejected', null, 'busy')
    this.busy = true
    let release!: (v: Uint8Array | null) => void
    const result = new Promise<Uint8Array | null>((resolve) => {
      release = resolve
    })
    this.cancel = () => release(null)
    const off = this.client.on('remote', (f) => {
      if (match(f)) release(f)
    })
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const sent: McSent = await this.client.remoteRequest(frame, allowed)
      timer = setTimeout(
        () => release(null),
        Math.min(60_000, Math.max(this.minWait, sent.timeoutMs * 2))
      )
      const response = await result
      if (!response)
        throw new MeshCoreError(
          this.client.isClosed ? 'closed' : 'timeout',
          null,
          frame[0] === CMD.SEND_LOGIN ? 'login_timeout' : 'probe_timeout'
        )
      if (!allowed()) throw new MeshCoreError('disabled')
      return response
    } finally {
      clearTimeout(timer)
      off()
      this.busy = false
      this.cancel = undefined
    }
  }
  async login(key: string, password: string, allowed: () => boolean) {
    if (utf8(password).length > 15 || password.includes('\0')) throw new MeshCoreError('rejected')
    const response = await this.exchange(
      encode.sendLogin(key, password),
      (f) =>
        (f[0] === PUSH.LOGIN_SUCCESS || f[0] === PUSH.LOGIN_FAIL) &&
        toHex(f.slice(2, 8)) === key.slice(0, 12),
      allowed
    )
    return decodeLoginResult(response)
  }
  async read(
    action: Probe,
    key: string,
    via: string[],
    allowed: () => boolean
  ): Promise<Reading[]> {
    const req = probe(action, key, via)
    const response = await this.exchange(req.frame, req.match, allowed)
    try {
      return req.decode(response)
    } catch {
      return invalid()
    }
  }
}

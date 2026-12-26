import { concat, i32le, u32le } from '../bytes'
import { CMD } from './constants'
import type { McDeviceInfo, McSelfInfo } from './codec'

// Offline subset of https://api.meshcore.nz/api/v1/config, 2026-12-26.
// Only RF parameters. Do not change network scopes or hash mode.
export const presets = [
  ['EU/UK', 869.618, 62.5, 8, 8],
  ['EU 433', 433.65, 62.5, 8, 8],
  ['US/CA', 910.525, 62.5, 7, 5],
  ['AU', 916.575, 62.5, 7, 7],
  ['NZ', 917.375, 62.5, 7, 5],
  ['BR', 923.125, 62.5, 8, 8],
] as const

export type RadioSettings = Pick<
  McSelfInfo,
  'radioFreq' | 'radioBw' | 'radioSf' | 'radioCr' | 'txPower' | 'lat' | 'lon'
> & { location: boolean }

export function settingsOf(s: McSelfInfo): RadioSettings {
  const { radioFreq, radioBw, radioSf, radioCr, txPower, lat, lon } = s
  return {
    radioFreq,
    radioBw,
    radioSf,
    radioCr,
    txPower,
    lat: lat ?? 0,
    lon: lon ?? 0,
    location: s.advertLocPolicy !== 0,
  }
}

export function editable(d: McDeviceInfo | null) {
  return !!d && [13, 14].includes(d.firmwareVerCode) && d.repeat !== undefined
}
function range(n: number | null, min: number, max: number, scale = 1) {
  return (
    typeof n === 'number' &&
    n >= min &&
    n <= max &&
    Math.abs(n * scale - Math.round(n * scale)) < 1e-6
  )
}

// companion-v1.17.1 and v1.19.0, MyMesh::handleCmdFrame. Never clear repeat
// or other contact flags through a short write. Change disclosure last when enabling.
export function settingsFrames(
  s: McSelfInfo,
  d: McDeviceInfo | null,
  v: RadioSettings
): Uint8Array[] | null {
  const { radioFreq: f, radioBw: b, radioSf: sf, radioCr: cr, txPower: p, location, lat, lon } = v
  if (
    !editable(d) ||
    !range(f, 150, 2500, 1000) ||
    !range(b, 7, 500, 1000) ||
    !range(sf, 5, 12) ||
    !range(cr, 5, 8) ||
    !range(p, -9, s.maxTxPower) ||
    typeof location !== 'boolean' ||
    (location && (!range(lat, -90, 90, 1e6) || !range(lon, -180, 180, 1e6)))
  )
    return null
  const frames: Uint8Array[] = []
  const was = settingsOf(s)
  const policy = new Uint8Array([
    CMD.SET_OTHER_PARAMS,
    s.contactFlags ?? Number(s.manualAddContacts),
    s.telemetryModes,
    Number(location),
    s.multiAcks,
  ])
  if (!location && was.location) frames.push(policy)
  if (f !== s.radioFreq || b !== s.radioBw || sf !== s.radioSf || cr !== s.radioCr)
    frames.push(
      concat(
        new Uint8Array([CMD.SET_RADIO_PARAMS]),
        u32le(Math.round(f * 1000)),
        u32le(Math.round(b * 1000)),
        new Uint8Array([sf, cr, Number(d?.repeat)])
      )
    )
  if (p !== s.txPower) frames.push(new Uint8Array([CMD.SET_RADIO_TX_POWER, p]))
  if (location && (lat !== was.lat || lon !== was.lon))
    frames.push(
      concat(
        new Uint8Array([CMD.SET_ADVERT_LATLON]),
        i32le(Math.round(lat! * 1e6)),
        i32le(Math.round(lon! * 1e6))
      )
    )
  if (location && !was.location) frames.push(policy)
  return frames
}

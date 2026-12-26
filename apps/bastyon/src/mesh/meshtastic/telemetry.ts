import { fromBinary } from '@bufbuild/protobuf'
import { Telemetry } from '@meshtastic/protobufs'

export type Metric =
  | 'battery'
  | 'voltage'
  | 'load'
  | 'airtime'
  | 'temperature'
  | 'humidity'
  | 'pressure'
  | 'lux'
  | 'wind'
export type Metrics = Partial<Record<Metric, { value: number; time: number }>>

function sample(time: number, fields: Partial<Record<Metric, number | undefined>>): Metrics {
  // A broken clock must not make all subsequent packets look stale.
  if (time > Date.now() / 1000 + 300) time = 0
  const result: Metrics = {}
  for (const key of Object.keys(fields) as Metric[]) {
    const value = fields[key]
    if (value !== undefined && Number.isFinite(value)) result[key] = { value, time }
  }
  return result
}
export function deviceMetrics(d: Telemetry.DeviceMetrics, time: number): Metrics {
  return sample(time, {
    battery: d.batteryLevel,
    voltage: d.voltage,
    load: d.channelUtilization,
    airtime: d.airUtilTx,
  })
}
export function decodeMetrics(payload: Uint8Array, received: number): Metrics {
  const t = fromBinary(Telemetry.TelemetrySchema, payload)
  const time = t.time || received
  if (t.variant.case === 'deviceMetrics') return deviceMetrics(t.variant.value, time)
  if (t.variant.case !== 'environmentMetrics') return {}
  const e = t.variant.value
  return sample(time, {
    temperature: e.temperature,
    humidity: e.relativeHumidity,
    pressure: e.barometricPressure,
    lux: e.lux,
    wind: e.windSpeed,
  })
}

export function mergeMetrics(old: Metrics = {}, next: Metrics = {}): Metrics {
  const result = { ...old }
  for (const key of Object.keys(next) as Metric[]) {
    const field = next[key]
    if (field && field.time >= (old[key]?.time ?? 0)) result[key] = field
  }
  return result
}

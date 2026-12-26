export interface LocationSample {
  source: string | null
  latitudeE6: number
  longitudeE6: number
  accuracyCm: number
  time: number
}
export interface PeerPosition {
  source: string
  via: string | null
  latitude: number
  longitude: number
  accuracy: number
  time: number
}

const address = /^[a-f0-9]{32}$/

// A third-party report must never replace a direct observation, even with
// a newer timestamp. Keep reports from different collectors separate.
export function mergeLocations(
  previous: PeerPosition[],
  from: string,
  self: string,
  samples: LocationSample[],
  accepts: (source: string) => boolean,
  now: number
): PeerPosition[] {
  if (!address.test(from) || !accepts(from) || from === self) return previous
  const key = (p: PeerPosition) => p.source + '/' + (p.via ?? '')
  const latest = new Map(previous.map((p) => [key(p), p]))
  for (const s of samples.slice(0, 257)) {
    const source = s.source ?? from
    if (
      !address.test(source) ||
      source === self ||
      !accepts(source) ||
      ![s.latitudeE6, s.longitudeE6, s.accuracyCm, s.time].every(Number.isSafeInteger) ||
      Math.abs(s.latitudeE6) > 90e6 ||
      Math.abs(s.longitudeE6) > 180e6 ||
      s.accuracyCm < 0 ||
      s.accuracyCm > 65535 ||
      s.time <= 0 ||
      s.time > now + 300
    )
      continue
    const point = {
      source,
      via: from === source ? null : from,
      latitude: s.latitudeE6 / 1e6,
      longitude: s.longitudeE6 / 1e6,
      accuracy: s.accuracyCm / 100,
      time: s.time,
    }
    const id = key(point)
    if ((latest.get(id)?.time ?? 0) < s.time) latest.set(id, point)
  }
  return [...latest.values()]
    .sort((a, b) => Number(!!a.via) - Number(!!b.via) || b.time - a.time)
    .slice(0, 512)
}

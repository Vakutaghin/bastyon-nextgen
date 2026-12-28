import { approximateBounds, decodeGeohash, type Bounds, type LatLng } from './geohash'

// GeoJSON uses longitude first. Each polygon has an exterior and optional holes.
type Ring = [number, number][]
export interface Region {
  id: string
  label: string
  polygons: Ring[][]
  bounds: Bounds
}

export function readRegion(value: unknown): Region | null {
  if (!value || typeof value !== 'object') return null
  const { id, label, polygons } = value as Region
  if (
    typeof id !== 'string' ||
    !id ||
    typeof label !== 'string' ||
    !label ||
    !Array.isArray(polygons) ||
    !polygons.length
  )
    return null
  const bounds = { west: 180, east: -180, south: 90, north: -90 }
  for (const polygon of polygons) {
    if (!Array.isArray(polygon) || !polygon.length) return null
    for (const ring of polygon) {
      if (!Array.isArray(ring) || ring.length < 4) return null
      for (const p of ring) {
        if (!Array.isArray(p)) return null
        const [x, y] = p
        if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 180 || Math.abs(y) > 90)
          return null
        bounds.west = Math.min(bounds.west, x)
        bounds.east = Math.max(bounds.east, x)
        bounds.south = Math.min(bounds.south, y)
        bounds.north = Math.max(bounds.north, y)
      }
    }
  }
  return { id, label, polygons, bounds }
}

export function fromPlace(raw: unknown): Region | null {
  if (!raw || typeof raw !== 'object') return null
  const place = raw as Record<string, unknown>
  const shape = place.geojson as { type?: string; coordinates?: unknown } | null
  if (!place.osm_id || !shape || !['Polygon', 'MultiPolygon'].includes(shape.type ?? ''))
    return null
  if (!['boundary', 'place'].includes(String(place.category ?? place.class))) return null
  return readRegion({
    id: String(place.osm_type) + place.osm_id,
    label: place.display_name,
    polygons: shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates,
  })
}

function inside([y, x]: LatLng, ring: Ring) {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!
    const [xj, yj] = ring[j]!
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

export function matchesRegions(regions: readonly Region[], geohash: string) {
  if (!regions.length) return true
  const point = decodeGeohash(geohash)
  if (!point) return false
  const [y, x] = point
  return regions.some(
    ({ bounds: b, polygons }) =>
      x >= b.west &&
      x <= b.east &&
      y >= b.south &&
      y <= b.north &&
      polygons.some((polygon) => polygon.every((ring, i) => inside(point, ring) === (i === 0)))
  )
}

export function regionPrefixes(regions: readonly Region[]) {
  const maxCount = Math.floor(300 / regions.length)
  return [...new Set(regions.flatMap((r) => approximateBounds(r.bounds, { maxCount })))]
}

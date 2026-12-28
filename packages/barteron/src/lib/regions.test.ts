import { expect, it } from 'vitest'
import { encodeGeohash } from './geohash'
import { fromPlace, matchesRegions, readRegion, regionPrefixes } from './regions'

const box = (x: number, y: number, width: number) => [
  [x, y],
  [x + width, y],
  [x + width, y + width],
  [x, y + width],
  [x, y],
]
const region = fromPlace({
  osm_type: 'relation',
  osm_id: 5,
  display_name: 'Region A',
  category: 'boundary',
  geojson: {
    type: 'MultiPolygon',
    coordinates: [[box(20, 38, 2), box(20.5, 38.5, 0.5)], [box(23, 39, 1)]],
  },
})!
it('keeps islands, excludes enclaves, neighbouring regions and offers without a location', () => {
  const list = [region]
  expect(matchesRegions(list, encodeGeohash([39.5, 23.5]))).toBe(true)
  expect(matchesRegions(list, encodeGeohash([38.8, 20.6]))).toBe(false)
  expect(matchesRegions(list, encodeGeohash([39, 22.5]))).toBe(false)
  expect(matchesRegions(list, '')).toBe(false)
  expect(matchesRegions([], '')).toBe(true)
})
it('uses the union for node requests and precise local filtering', () => {
  const second = readRegion({ id: 'b', label: 'B', polygons: [[box(-3, 36, 1)]] })!
  const hashes = regionPrefixes([region, second])
  for (const hash of [encodeGeohash([39.5, 23.5]), encodeGeohash([36.5, -2.5])]) {
    expect(hashes.some((p) => hash.startsWith(p))).toBe(true)
    expect(matchesRegions([region, second], hash)).toBe(true)
  }
})
it('rejects incomplete geographic data', () => {
  expect(readRegion({ ...region, polygons: [[[[0, 1]]]] })).toBeNull()
  expect(fromPlace({ category: 'place', geojson: { type: 'Point' } })).toBeNull()
})

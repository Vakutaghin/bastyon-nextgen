import { defineMarketStore } from './market-store'
import { matchesRegions, readRegion, regionPrefixes, type Region } from '../lib/regions'
import { computed, markRaw, ref, shallowRef, watch } from 'vue'
import { requestGeolocation, reverseGeocode, type NominatimPlace } from '../api/geo'
import { isBrighteon } from '../api/queries'
import { i18n } from '../i18n'
import {
  areaFromStored,
  centerForTimeZone,
  deviceTimeZone,
  storedFromArea,
  type Area,
} from '../lib/area'
import {
  approximateBounds,
  fitBrighteon,
  fromLeafletBounds,
  type LatLng,
  type LeafletBoundsJson,
} from '../lib/geohash'
import { useSessionStore } from './session'
import { useUserStored } from './stored'

/** What the old app kept under `<address>_location`: the map view the feed is filtered by. */
export interface StoredLocation {
  /** Map centre. */
  regions?: Region[]
  geohash: string | null
  zoom: number | null
  /** Visible area; `null` — no place filter. */
  bounds: LeafletBoundsJson | null
}

const EMPTY: StoredLocation = { geohash: null, zoom: null, bounds: null }

function valid(value: unknown): StoredLocation {
  if (!value || typeof value !== 'object') return EMPTY
  const v = value as Partial<StoredLocation>
  if (Array.isArray(v.regions)) {
    const regions = v.regions.map(readRegion).filter((r): r is Region => !!r)
    if (regions.length) return { ...EMPTY, regions: markRaw(regions) }
  }
  const b = v.bounds
  const number = (n: unknown, limit: number) =>
    typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= limit
  // Leaflet counts longitude past ±180 when the map is dragged round; latitude stops at the poles.
  const boundsOk =
    !!b &&
    number(b._southWest?.lat, 90) &&
    number(b._northEast?.lat, 90) &&
    number(b._southWest?.lng, 540) &&
    number(b._northEast?.lng, 540)
  return {
    geohash: typeof v.geohash === 'string' ? v.geohash : null,
    zoom: typeof v.zoom === 'number' ? v.zoom : null,
    bounds: boundsOk ? b! : null,
  }
}

/** City, town or region of a Nominatim place; the country when nothing else. */
export function cityOf(place: NominatimPlace): string | null {
  const a = place.address ?? {}
  return a.city || a.town || a.village || a.state || a.county || a.country || null
}

/** Place filter of the catalog and the device location. */
export const useLocationStore = defineMarketStore('location', () => {
  const session = useSessionStore()
  const kept = useUserStored('location', EMPTY, valid)
  const stored = kept.value
  /** Device location from Bastyon, once known. */
  const device = shallowRef<LatLng | null>(null)
  const deviceStatus = ref<'unknown' | 'locating' | 'ok' | 'denied' | 'failed' | 'timeout'>(
    'unknown'
  )

  const save = kept.set

  function set(value: Partial<StoredLocation>) {
    save(valid({ ...stored.value, ...value }))
  }

  /** `onlyBounds` keeps the map view but drops the filter. */
  function reset(onlyBounds = false) {
    save(onlyBounds && !stored.value.regions ? { ...stored.value, bounds: null } : EMPTY)
  }

  const regions = computed(() => stored.value.regions ?? [])
  const regionLabel = computed(() => regions.value.map((r) => r.label.split(',')[0]).join(', '))
  function setRegions(selected: Region[]) {
    save(valid({ regions: selected }))
  }
  const includes = (offer: { geohash: string }) => matchesRegions(regions.value, offer.geohash)

  /** Centre and radius of the stored map view; also kept after «Все регионы». */
  const area = computed(() => areaFromStored(stored.value))

  /** Saves an area as the filter of every list. */
  function setArea(value: Area) {
    save(valid(storedFromArea(value)))
  }

  /**
   * Where a map opens: the stored centre, the device, or the time zone (old
   * `getDefaultLocation`). Brighteon shows Canada and the USA only, so the
   * time zone's place outside them gives way to their centre, as before.
   */
  const mapCenter = computed<LatLng>(() => {
    const known = area.value?.center ?? device.value
    if (known) return known
    const zone = centerForTimeZone(deviceTimeZone())
    return isBrighteon(session.appinfo) ? fitBrighteon(zone) : zone
  })

  /**
   * City of the area centre for «Москва · 10 км» (old `onlyCity`). One
   * Nominatim request per centre and language; the mock stays offline.
   */
  const placeName = ref<string | null>(null)
  let placeKey = ''
  watch(
    () => [area.value?.center.join(','), i18n.global.locale.value, session.onlineMaps] as const,
    async ([center, locale, onlineMaps]) => {
      const key = `${center}|${locale}`
      if (!center || !onlineMaps || key === placeKey) return
      placeKey = key
      placeName.value = null
      const place = await reverseGeocode(area.value!.center, { locale, zoom: 10 }).catch(() => null)
      if (placeKey === key) placeName.value = place ? cityOf(place.raw) : null
    },
    { immediate: true }
  )

  /** Geohash prefixes for `location` of feed requests; empty — everywhere. */
  const feedLocation = computed(() =>
    regions.value.length
      ? regionPrefixes(regions.value)
      : stored.value.bounds
        ? approximateBounds(fromLeafletBounds(stored.value.bounds))
        : []
  )

  /** Asks Bastyon for the device location; `ask` shows the permission prompt if needed. */
  async function locate(ask = false): Promise<LatLng | null> {
    const sdk = session.sdk
    if (!sdk) return null
    deviceStatus.value = 'locating'
    const result = await requestGeolocation(sdk, ask)
    if (result.status === 'ok') {
      device.value = result.point
      deviceStatus.value = 'ok'
      return result.point
    }
    deviceStatus.value = result.status
    return null
  }

  return {
    stored,
    area,
    mapCenter,
    placeName,
    setArea,
    device,
    deviceStatus,
    canLocate: computed(() => !session.standalone || session.android),
    locationError: computed(() => {
      if (deviceStatus.value === 'denied')
        return session.android ? 'native.denied' : 'location.denied'
      if (deviceStatus.value === 'timeout') return 'native.timeout'
      if (deviceStatus.value === 'failed') return 'native.noLocation'
      return null
    }),
    feedLocation,
    regions,
    regionLabel,
    setRegions,
    includes,
    filtered: computed(() => !!regions.value.length || !!stored.value.bounds),
    set,
    reset,
    locate,
  }
})

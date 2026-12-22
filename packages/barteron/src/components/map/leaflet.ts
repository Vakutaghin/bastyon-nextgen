import { TILES } from '../../api/resources'
import { marketFetch } from '../../runtime/context'
import { releaseImage, showImage } from '../../runtime/image'
import type * as Leaflet from 'leaflet'

export type L = typeof Leaflet

let loading: Promise<L> | null = null

export function loadLeaflet(): Promise<L> {
  loading ??= Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')])
    .then(([module]) => ((module as unknown as { default?: L }).default ?? module) as L)
    .catch((error) => {
      loading = null
      throw error
    })
  return loading
}

export const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'

/** Tiles in Bastyon and standalone: the mock (plain browser, e2e) makes no outside requests. */
export function addTiles(leaflet: L, map: Leaflet.Map, online: boolean): void {
  if (!online) return
  const fetcher = marketFetch()
  class MarketTiles extends leaflet.GridLayer {
    override createTile({ x, y, z }: Leaflet.Coords, done: Leaflet.DoneCallback) {
      const tile = document.createElement('img')
      tile.alt = ''
      tile.onload = () => done(undefined, tile)
      tile.onerror = () => done(new Error('tile_unavailable'), tile)
      showImage(tile, `${TILES}/${z}/${x}/${y}.png`, fetcher)
      return tile
    }
  }
  const layer = new MarketTiles({ maxZoom: 19, attribution: TILE_ATTRIBUTION })
  layer.on('tileunload', ({ tile }) => {
    tile.onload = null
    tile.onerror = null
    releaseImage(tile)
  })
  layer.addTo(map)
}

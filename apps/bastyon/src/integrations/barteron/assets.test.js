import { expect, it } from 'vitest'
import { marketOnlyAssets } from '../../../scripts/barteron-assets.mjs'

const chunk = (fileName, options) => ({
  type: 'chunk',
  fileName,
  imports: [],
  dynamicImports: [],
  ...options,
})
const entry = '/src/integrations/barteron/market.vue'
const graph = {
  feed: chunk('feed', {
    isEntry: true,
    imports: ['shared'],
    dynamicImports: ['market', 'retry', 'chat'],
  }),
  shared: chunk('shared', { viteMetadata: { importedAssets: ['icon'] } }),
  chat: chunk('chat', { imports: ['player'] }),
  market: chunk('market', { facadeModuleId: entry, imports: ['catalog'] }),
  retry: chunk('retry', { facadeModuleId: entry + '?retry', imports: ['catalog'] }),
  catalog: chunk('catalog', {
    imports: ['shared', 'player'],
    dynamicImports: ['map', 'locale'],
    viteMetadata: { importedCss: ['market.css'], importedAssets: ['font', 'icon'] },
  }),
  map: chunk('map', { imports: ['catalog'], code: 'const deps = ["assets/map.css"]' }),
}

it('keeps shared assets in the offline shell and defers both marketplace entries', () => {
  expect(marketOnlyAssets(graph)).toEqual(
    new Set(['market', 'retry', 'catalog', 'market.css', 'font', 'locale', 'map', 'assets/map.css'])
  )
})

it('rejects a Bastyon build without the embedded marketplace', () => {
  expect(() => marketOnlyAssets({ feed: graph.feed })).toThrow('Missing embedded Barteron')
})

it('rejects a static import from the feed', () => {
  const feed = chunk('feed', { isEntry: true, imports: ['market'] })
  expect(() => marketOnlyAssets({ ...graph, feed })).toThrow('lazy import')
})

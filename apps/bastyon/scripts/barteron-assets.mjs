// Workbox otherwise downloads the entire marketplace before its first visit.
// Follow both static and lazy routes. Anything also reached by the host stays
// in the offline shell, including shared fonts, styles and the catalog icon.
export function marketOnlyAssets(bundle) {
  const chunks = Object.values(bundle).filter((file) => file.type === 'chunk')
  const entries = new Set(
    chunks
      .filter((file) =>
        file.facadeModuleId
          ?.replaceAll('\\', '/')
          .split('?')[0]
          .endsWith('/integrations/barteron/market.vue')
      )
      .map((file) => file.fileName)
  )
  if (!entries.size) throw new Error('Missing embedded Barteron in Bastyon build')
  const host = new Set()
  const lazy = new Set()
  function visit(name, seen) {
    if (seen.has(name)) return
    seen.add(name)
    const file = bundle[name]
    if (file?.type !== 'chunk') return
    for (const dep of file.imports) visit(dep, seen)
    for (const dep of file.dynamicImports) {
      if (!entries.has(dep)) visit(dep, seen)
    }
    for (const css of file.viteMetadata?.importedCss ?? []) seen.add(css)
    for (const asset of file.viteMetadata?.importedAssets ?? []) seen.add(asset)
  }
  for (const entry of chunks.filter((file) => file.isEntry)) visit(entry.fileName, host)
  for (const entry of entries) {
    if (host.has(entry)) throw new Error('Barteron must be a lazy import')
    visit(entry, lazy)
  }
  for (const name of host) lazy.delete(name)
  // A CSS-only dynamic import (Leaflet) has no chunk after Vite's CSS split.
  // Its filename is still referenced by the importing chunk's preload list.
  for (const name of lazy) {
    const code = bundle[name]?.code ?? ''
    for (const [, css] of code.matchAll(/["'](assets\/[^"']+\.css)["']/g)) {
      if (!host.has(css)) lazy.add(css)
    }
  }
  return lazy
}

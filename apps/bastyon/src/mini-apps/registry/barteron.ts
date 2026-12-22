import { barteron } from '@nextgen/barteron/identity'
import icon from '@nextgen/barteron/icon.png'

// Opt-in for closed builds. Release defaults to the original mini-app.
// Build configuration, never the URL, a stored manifest or a registry response.
export const barteronMode: 'embedded' | 'iframe' =
  import.meta.env.VITE_BARTERON_MODE === 'embedded' ? 'embedded' : 'iframe'
export const previewBarteron = barteronMode === 'embedded'
export const isMarketPreview = (id: unknown) => previewBarteron && id === barteron.id
export const barteronIcon = icon

type Identity = { id: string; publicId?: string; scope?: string; name?: string }
const normalize = (text?: string) =>
  typeof text === 'string' ? text.trim().toLowerCase().replace(/\s+/g, ' ') : ''
const names = new Set([barteron.name, ...barteron.previousNames].map(normalize))

/** Reserved for display only. Neither the name nor p.s2 authorizes a launch. */
export function occupiesBarteron(entry: Identity): boolean {
  const scope = normalize(entry.scope)
    .replace(/^https?:\/\//, '')
    .split(/[/?#:]/)[0]
  return (
    normalize(entry.id) === barteron.id ||
    normalize(entry.publicId) === barteron.id ||
    names.has(normalize(entry.name)) ||
    scope === barteron.scope
  )
}

/** A matching shelf slot can be filled with our own metadata, never the remote rating. */
export function isBarteronSlot(entry: Identity): boolean {
  return (
    normalize(entry.scope)
      .replace(/^https?:\/\//, '')
      .replace(/\/$/, '') === barteron.scope &&
    (entry.id === barteron.id || entry.publicId === barteron.id)
  )
}

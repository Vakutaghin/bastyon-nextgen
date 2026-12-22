import { describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { barteron } from '@nextgen/barteron/identity'
import { RemoteAppsLoader } from '../registry/remote-registry'
import { getBuiltInIconUrl } from '../registry/built-in'
import { useAppsStore } from '../store/apps-store'
import { assertInstallIdentity, remoteEntryToInstalled } from '../store/apps-installer'
import { pickShelfApps, loadPopularApps, resetPopularAppsCache } from './popular-apps'
import { barteronPin, marketplaceCard, searchApps, visibleHistory } from './resolve-visible-apps'
import { miniAppImage } from './mini-app-image'

vi.mock('../registry/barteron', async (load) => ({
  ...(await load<typeof import('../registry/barteron')>()),
  previewBarteron: true,
}))

const old = {
  id: barteron.id,
  scope: barteron.scope,
  name: 'Barteron',
  icon: 'https://old.example/icon',
  rating: 12,
}
const other = { id: 'test', scope: 'barteron.club.example', name: 'Other', rating: 9 }
const stand = {
  id: 'barterontest.app',
  scope: 'test.barter.pocketnet.app',
  name: 'Barteron NextGen (test)',
  rating: 2,
}
const hash = 'f'.repeat(64)
const wire = {
  s2: hash,
  p: { s1: JSON.stringify({ n: old.name, s: old.scope }), s2: old.id },
  ad: { r: 12 },
}
const collisions = [
  old,
  { ...old, scope: 'fake.example' },
  { ...other, name: '  БАРТЕРОН ' },
  { ...other, scope: 'https://Barteron.club/child' },
  { ...other, publicId: old.id },
]

describe('Barteron catalog preview', () => {
  it('resolves both registry shapes and cached results without trusting their presentation', async () => {
    const page = await new RemoteAppsLoader(async () => [wire, ...collisions, other, stand]).load({
      pageSize: 8,
    })
    expect(page.hasMore).toBe(true)
    expect(page.apps[0]).toMatchObject({ id: hash, publicId: old.id })
    const results = searchApps(page.apps, 'обмен', 'ru-RU', 4)
    expect(results.map((app) => app.id)).toEqual([old.id, other.id, stand.id])
    expect(results[0]).toMatchObject({ ...barteronPin, description: barteron.descriptions.ru })
    expect(results[0]).not.toHaveProperty('rating')
    expect(getBuiltInIconUrl(old.scope)).toBe(barteronPin.icon)
    expect(miniAppImage(barteronPin.icon, true)).toBe(barteronPin.icon)
    expect(miniAppImage(old.icon, true)).toBeNull()
    expect(miniAppImage('/arbitrary/path')).toBeNull()
  })
  it.each(['Barteron', 'Barteron NextGen', 'бартерон', 'обмен', 'ПРОДАВАЙТЕ', '  Trade '])(
    'matches %s even offline',
    (term) => {
      expect(searchApps([], term, 'ru', 4)).toEqual([marketplaceCard('', 'marketplace', 'ru')])
    }
  )
  it('localizes the card and respects category and text', () => {
    expect(marketplaceCard('', 'finance', 'fr')).toBeNull()
    expect(marketplaceCard('музыка', null, 'ru')).toBeNull()
    for (const [locale, description] of Object.entries(barteron.descriptions))
      expect(marketplaceCard('', null, locale)?.description).toBe(description)
  })
  it('projects history without renaming unrelated ids or rewriting persisted values', () => {
    const entry = { kind: 'app' as const, value: old.id, meta: old, label: old.name, addedAt: 3 }
    const query = { kind: 'query' as const, value: old.name, addedAt: 2 }
    const history = [entry, query, { ...entry, value: hash }, entry]
    expect(visibleHistory(history)).toEqual([
      { ...entry, label: barteron.name, meta: barteronPin },
      query,
    ])
    expect(history[0]).toBe(entry)
    expect(entry.meta.icon).toBe(old.icon)
  })
  it('fills the same shelf position once, including from cache, and keeps existing restrictions', async () => {
    resetPopularAppsCache()
    const loader = new RemoteAppsLoader(async () => [wire, wire])
    const load = vi.fn(async () => loader)
    expect(await loadPopularApps(load)).toEqual([barteronPin])
    expect(await loadPopularApps(load)).toEqual([barteronPin])
    expect(load).toHaveBeenCalledOnce()
    expect(pickShelfApps([other, old, old, stand])).toEqual([other, barteronPin, stand])
    expect(
      pickShelfApps([
        { ...old, tags: ['VPN'] },
        { ...old, rating: 0 },
        { ...old, scope: 'fake.example' },
        other,
      ])
    ).toEqual([other])
  })
  it('cannot install a collision before initialization or as a local override', () => {
    setActivePinia(createPinia())
    const store = useAppsStore()
    for (const collision of collisions) {
      expect(store.installFromRemoteEntry(collision)).toBeNull()
      expect(() =>
        assertInstallIdentity({ ...remoteEntryToInstalled(collision), source: 'local' }, {})
      ).toThrow(/id-impersonation/)
    }
    expect(store.byId(old.id)).toBeUndefined()
    expect(store.installFromRemoteEntry(stand)?.manifest.id).toBe(stand.id)
  })
})

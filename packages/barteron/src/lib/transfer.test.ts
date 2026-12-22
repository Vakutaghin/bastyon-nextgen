import { describe, it, expect } from 'vitest'
import { newDraft, draftEntries } from '../models/draft'
import { demoDeals } from '../testing/mock-data'
import { blockStorage, fillStorage } from '../test/storage'
import { embedded } from '../runtime/context'
import { userKey, readStored, removeStored, storedKeys, writeStored } from './storage'
import { exportTransfer, importTransfer, parseTransfer, MAX_BYTES } from './transfer'

const owner = 'PMockUser1111111111111111111111111'
const other = 'PSecondUser11111111111111111111111'
const key = (name: string) => userKey(name, owner)
const a = 'a'.repeat(64),
  b = 'b'.repeat(64)
const source = {
  ...newDraft('PKOIN', 123),
  caption: 'Книга',
  geohash: 'ucfv0',
  video: 'hidden',
  token: 'test',
  point: { address: 'hidden' },
}
const data = () => {
  localStorage.setItem(owner + '_offer_draft', JSON.stringify(source))
  localStorage.setItem(owner + '_like', JSON.stringify([a, b, a]))
  localStorage.setItem(owner + '_deals', JSON.stringify(demoDeals(owner).deals.slice(0, 1)))
  localStorage.setItem(owner + '_safeDeal', '{"hidden":{}}')
  localStorage.setItem(owner + '_search_history', '["hidden"]')
  localStorage.setItem(other + '_offer_draft', JSON.stringify({ ...source, caption: 'hidden' }))
  return exportTransfer(owner)
}
describe('Barteron data transfer', () => {
  it('migrates each owner once and never reads bare host keys inside Bastyon', () => {
    localStorage.setItem('like', JSON.stringify([a]))
    localStorage.setItem(owner + '_like', JSON.stringify([b]))
    embedded.fetch = fetch
    try {
      expect(readStored(userKey('like'), [])).toEqual([])
      expect(readStored(key('like'), [])).toEqual([])
    } finally {
      delete embedded.fetch
    }
    expect(readStored(userKey('like'), [])).toEqual([a])
    expect(readStored(key('like'), [])).toEqual([b])
    expect(readStored(userKey('like', other), [])).toEqual([])
    removeStored(key('like'))
    expect(readStored(key('like'), [])).toEqual([])
    expect(localStorage.getItem(owner + '_like')).toEqual(JSON.stringify([b]))
  })
  it('does not mark refused migrations or copy unsupported versions', () => {
    localStorage.setItem(owner + '_like', JSON.stringify([a]))
    localStorage.setItem(owner + '_offer_draft', '{"v":2}')
    const restore = fillStorage()
    try {
      expect(readStored(key('like'), [])).toEqual([a])
    } finally {
      restore()
    }
    expect(localStorage.getItem('migrated:' + key('like'))).toBeNull()
    expect(readStored(key('like'), [])).toEqual([a])
    expect(localStorage.getItem('migrated:' + key('like'))).toBe('1')
    expect(readStored(key('offer_draft'), null)).toBeNull()
  })
  it('excludes private state and rejects foreign, malformed and modified records', () => {
    const input = data()
    expect(input.drafts).toHaveLength(1)
    expect(input.deals).toHaveLength(1)
    expect(JSON.stringify(input)).not.toMatch(/hidden|geohash|ucfv0|token|safeDeal|search_history/)
    for (const change of [
      { owner: other },
      { network: 'testnet' },
      { version: 0 },
      { token: '' },
      { favorites: [a.repeat(2)] },
      { favorites: Array(2001).fill(a) },
      { drafts: [{ ...input.drafts[0], video: 'hidden' }] },
      { deals: [{ ...input.deals[0], fee: '80' }] },
    ]) {
      expect(() => parseTransfer(JSON.stringify({ ...input, ...change }), owner)).toThrow()
    }
    expect(() => parseTransfer(' '.repeat(MAX_BYTES + 1), owner)).toThrow()
  })
  it('merges ids, verifies deal terms and preserves conflicting and subsequently edited drafts on retry', async () => {
    const input = data()
    localStorage.clear()
    writeStored(key('like'), [a])
    writeStored(key('offer_draft'), { ...source, caption: 'Local' })
    await importTransfer(input, () => owner)
    const entries = () =>
      draftEntries(
        owner,
        storedKeys(key('offer_draft')).map((k) => [k, readStored(k, null)])
      )
    expect(
      entries()
        .map((v) => v.draft.caption)
        .sort()
    ).toEqual(['Local', 'Книга'])
    const copy = entries().find((v) => v.copy)!
    writeStored(copy.key, { ...copy.draft, caption: 'Edited' })
    localStorage.removeItem(Object.keys(localStorage).find((k) => k.includes(':import:'))!)
    await importTransfer(input, () => owner)
    await importTransfer(input, () => owner)
    expect(
      entries()
        .map((v) => v.draft.caption)
        .sort()
    ).toEqual(['Edited', 'Local'])
    expect(readStored(key('like'), [])).toEqual([a, b])
    expect(readStored(key('deals'), [])).toHaveLength(1)
    expect(readStored(key('safeDeal'), null)).toBeNull()
  })
  it('does not import after owner changes or report success when storage refuses', async () => {
    const input = data()
    localStorage.clear()
    let current = owner
    const pending = importTransfer(input, () => current)
    current = other
    await expect(pending).rejects.toThrow()
    const restore = fillStorage()
    try {
      await expect(importTransfer(input, () => owner)).rejects.toThrow()
    } finally {
      restore()
    }
    expect(localStorage.length).toBe(0)
    const unblock = blockStorage()
    try {
      expect(() => exportTransfer(owner)).toThrow()
    } finally {
      unblock()
    }
    await importTransfer(input, () => owner)
    expect(readStored(key('like'), [])).toEqual([a, b])
  })
})

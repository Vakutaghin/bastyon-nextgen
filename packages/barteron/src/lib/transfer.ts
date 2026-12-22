import { draftEntries, draftHasContent, readDraft, type OfferDraft } from '../models/draft'
import { isJsonObject, isTxid } from '../models/tx'
import { parseDealQuery, type DealParams } from '../models/safe-deal'
import { MAX_STORED_DEALS, type StoredDeal } from '../stores/deals'
import { importValues, network, readStored, storageKeepsAll, storedKeys, userKey } from './storage'

export const MAX_BYTES = 1024 * 1024
const format = 'barteron-transfer'
const fields = [
  'v',
  'hash',
  'baseTxHash',
  'caption',
  'description',
  'tag',
  'condition',
  'exchange',
  'tags',
  'price',
  'currency',
  'fixCurrency',
  'priceFrom',
  'fee',
  'updatedAt',
] as const
type PortableDraft = Pick<OfferDraft, (typeof fields)[number]>
export interface Transfer {
  format: typeof format
  version: 1
  network: typeof network
  owner: string
  favorites: string[]
  drafts: PortableDraft[]
  deals: DealParams[]
}

function requireValid(value: unknown): asserts value {
  if (!value) throw new Error('invalid')
}

function exact(value: unknown, names: readonly string[]): asserts value is Record<string, unknown> {
  requireValid(
    isJsonObject(value) &&
      Object.keys(value).length === names.length &&
      names.every((name) => Object.prototype.hasOwnProperty.call(value, name))
  )
}

function project(draft: OfferDraft) {
  return Object.fromEntries(fields.map((name) => [name, draft[name]])) as PortableDraft
}

function portable(value: unknown) {
  exact(value, fields)
  const draft = readDraft(value)
  requireValid(
    draft &&
      draftHasContent(draft) &&
      draft.tags.length <= 150 &&
      draft.caption.length <= 512 &&
      draft.description.length <= 32768 &&
      draft.price.length <= 100 &&
      /^[A-Z]{3,8}$/.test(draft.currency) &&
      Number.isSafeInteger(draft.updatedAt) &&
      draft.updatedAt >= 0 &&
      fields.every((name) => JSON.stringify(value[name]) === JSON.stringify(draft[name]))
  )
  return project(draft)
}

function deal(value: unknown) {
  exact(value, ['id', 'offer', 'buyer', 'validator', 'fee'])
  requireValid(Object.values(value).every((v) => typeof v === 'string' && v.length <= 128))
  const { params, problem } = parseDealQuery(value)
  requireValid(params && !problem)
  return params
}

export function parseTransfer(text: string, owner: string): Transfer {
  requireValid(text.length <= MAX_BYTES && new TextEncoder().encode(text).length <= MAX_BYTES)
  const data: unknown = JSON.parse(text)
  exact(data, ['format', 'version', 'network', 'owner', 'favorites', 'drafts', 'deals'])
  requireValid(
    data.format === format &&
      data.version === 1 &&
      data.network === network &&
      /^[a-zA-Z0-9]{26,50}$/.test(owner) &&
      data.owner === owner
  )
  const { favorites, drafts, deals } = data
  requireValid(
    Array.isArray(favorites) &&
      favorites.length <= 2000 &&
      favorites.every(isTxid) &&
      Array.isArray(drafts) &&
      drafts.length <= 100 &&
      Array.isArray(deals) &&
      deals.length <= MAX_STORED_DEALS
  )
  return {
    format,
    version: 1,
    network,
    owner,
    favorites: [...new Set<string>(favorites)],
    drafts: drafts.map(portable),
    deals: deals.map(deal),
  }
}

function localDrafts(owner: string) {
  return draftEntries(
    owner,
    storedKeys(userKey('offer_draft', owner)).map((k) => [k, readStored(k, null)])
  )
}

export function exportTransfer(owner: string) {
  if (!storageKeepsAll()) throw new Error('storage')
  const drafts = localDrafts(owner).map(({ draft }) => project(draft))
  const favorites = readStored<string[]>(userKey('like', owner), [])
  const deals = readStored<StoredDeal[]>(userKey('deals', owner), []).map(
    ({ id, offer, buyer, validator, fee }) => ({ id, offer, buyer, validator, fee })
  )
  return parseTransfer(
    JSON.stringify({ format, version: 1, network, owner, favorites, drafts, deals }),
    owner
  )
}

async function fingerprint(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
}

// Deterministic slots make retry safe even if the process dies after only
// part of the writes. Never use a file-provided key, path, URL or payment flag.
export async function importTransfer(input: Transfer, current: () => string | null) {
  const owner = current()
  requireValid(owner)
  const data = parseTransfer(JSON.stringify(input), owner)
  const drafts = await Promise.all(
    data.drafts.map(async (d) => ({
      key: userKey(
        'offer_draft' + (d.hash ? '_' + d.hash : '') + '_copy_' + (await fingerprint(d)),
        owner
      ),
      draft: readDraft(d)!,
    }))
  )
  const marker = userKey('import:' + (await fingerprint(data)), owner)
  const apply = () => {
    requireValid(current() === owner)
    if (!storageKeepsAll()) throw new Error('storage')
    if (localStorage.getItem(marker) === '1') return
    const writes = new Map<string, unknown>()
    const like = userKey('like', owner)
    const deals = userKey('deals', owner)
    const list = (key: string): unknown[] => {
      const raw = localStorage.getItem(key)
      const value: unknown = raw === null ? readStored(key, []) : JSON.parse(raw)
      requireValid(Array.isArray(value))
      return value
    }
    if (data.favorites.length) writes.set(like, [...new Set([...list(like), ...data.favorites])])
    if (data.deals.length) {
      const links = list(deals)
      for (const link of data.deals) {
        const found = links.find((v) => isJsonObject(v) && v.id === link.id)
        if (isJsonObject(found)) {
          requireValid(Object.entries(link).every(([k, v]) => found[k] === v))
        } else links.push({ ...link, savedAt: Date.now() })
      }
      requireValid(links.length <= MAX_STORED_DEALS)
      writes.set(deals, links)
    }
    const existing = new Set(localDrafts(owner).map(({ draft }) => JSON.stringify(project(draft))))
    for (const { key, draft } of drafts) {
      if (localStorage.getItem(key) === null && !existing.has(JSON.stringify(project(draft))))
        writes.set(key, draft)
    }
    importValues(writes)
    importValues(new Map([[marker, 1]]))
  }
  if (navigator.locks) await navigator.locks.request(userKey('import', owner), apply)
  else apply()
}

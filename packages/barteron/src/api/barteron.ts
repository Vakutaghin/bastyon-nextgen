/**
 * Node reads Barteron uses, through `sdk.rpc` of the host. Requests and
 * parameter shapes follow the old `src/js/sdk.js`; the node side is
 * pocketnet.core `src/pocketdb/web/BarteronRpc.cpp` (argument names are
 * matched case-insensitively there, so the old camelCase names work).
 *
 * Every list goes through the ban list here, so no screen can forget it.
 */

import { isBanned, loadBanList, withoutBanned } from '../config/ban'
import { parseAccount, type BarteronAccount } from '../models/account'
import { parseOffer, type Offer } from '../models/offer'
import { parseUserProfile, type UserProfile } from '../models/profile'
import { parseReview, parseScore, type OfferScore, type Review } from '../models/review'
import { parseTransfers, type DealTransfer } from '../models/deal-transfer'
import { isJsonObject, isTxid, TX_TYPE, type RawTx } from '../models/tx'
import type { BarteronHost } from '../contracts'

export interface Pagination {
  /** Height the first page was read at: later pages stay consistent while new offers arrive. */
  topHeight?: number
  pageStart?: number
  /** The node's default is 10. */
  pageSize?: number
  orderBy?: 'height' | 'location' | 'price'
  orderDesc?: boolean
}

/** Filters shared by the feed, the groups and the deals. */
export interface OfferFilters {
  /** Offer language, `ru-RU`. Brighteon forces `en-US`. */
  lang?: string
  /** Geohash prefixes; an offer matches when its geohash starts with one of them. */
  location?: string[]
  /** Hundredths of PKOIN, like the price on chain. */
  priceMin?: number
  priceMax?: number
  /** SQL LIKE pattern over caption and description; see `searchPattern`. */
  search?: string
}

export interface FeedRequest extends OfferFilters, Pagination {
  /** Category ids, already expanded to subcategories. */
  tags?: number[]
}

export interface GroupsRequest extends FeedRequest {
  /** Geohash length to group by. */
  locationGroup: number
}

export interface OfferGroup {
  location: string
  count: number
}

/** Offers that could be exchanged for mine. */
export interface DealsRequest extends OfferFilters, Pagination {
  /** What I want: categories their offers are in. */
  theirTags: number[]
  /** What I have: categories their offers accept. */
  myTags: number[]
  addresses?: string[]
  excludeAddresses?: string[]
}

/** Three-way exchange: me → target → intermediate → me. */
export interface ComplexDealsRequest {
  myTag: number
  theirTags: number[]
  excludeAddresses?: string[]
  location?: string[]
  lang?: string
}

export interface ComplexDeal {
  target: Offer
  intermediates: Offer[]
}

export interface OfferDetailsRequest {
  offerIds: string[]
  includeAccounts?: boolean
  includeScores?: boolean
  includeComments?: boolean
  includeCommentScores?: boolean
}

export interface OfferDetails {
  scores: OfferScore[]
  reviews: Review[]
  /** Score transactions on reviews, as the node returns them. */
  commentScores: RawTx[]
  accounts: BarteronAccount[]
}

/** Codes the previous Bastyon itself counts as «no answer» (js/lib/client/api.js); `timeout` — bastyon-nextgen. */
const SILENT_CODES: readonly unknown[] = [408, -28, 2000, 'timeout']
/** Texts of a request nobody answered, in both hosts and in browsers. */
const SILENT_TEXT =
  /failed to fetch|load failed|network|timeout|timed out|unreachable|no bastyon server|no rpc servers|servers failed|proxy|offline|abort/i

/**
 * Whether a refused request still had the node answer: it sent an error of
 * its own, a bad parameter or nothing found. «Нет связи с сетью» must not
 * count those (audit, finding 54). The hosts send:
 * - the previous Bastyon: the node's error with a numeric `code`, or its own
 *   string ('TypeError: Failed to fetch', 'proxy');
 * - bastyon-nextgen: `{message, name}` — the node's text with name `Error`,
 *   or `UnreachableError`, `rpc_timeout` and «All RPC servers failed» when
 *   nobody answered (the last is how the host's own screens read it too).
 *
 * Anything unclear counts as no answer, as before.
 */
export function nodeAnswered(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const e = error as { code?: unknown; message?: unknown; error?: unknown; name?: unknown }
  if (SILENT_CODES.includes(e.code)) return false
  const text = [e.message, e.error, e.name].filter((v) => typeof v === 'string').join(' ')
  if (SILENT_TEXT.test(text)) return false
  if (typeof e.code === 'number') return true
  return e.name === 'Error' && typeof e.message === 'string' && e.message.trim() !== ''
}

/** «велосипед» → `%велосипед%`, as the old catalog sent it. */
export const searchPattern = (text: string): string => `%${text.trim()}%`

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

const isTx = (value: unknown): value is RawTx =>
  isJsonObject(value) && typeof value.hash === 'string'

const txs = (value: unknown): RawTx[] => asArray(value).filter(isTx)

function offers(value: unknown, withBanned = false): Offer[] {
  const all = txs(value)
    .filter((tx) => tx.type !== TX_TYPE.contentDelete)
    .map((tx) => parseOffer(tx))
  return withBanned ? all : withoutBanned(all)
}

export interface OfferPage {
  offers: Offer[]
  /** Offers the node sent, before the ban list: tells whether another page may follow. */
  received: number
  /**
   * Height of the first offer the node sent, hidden or not, as the old app
   * took it: «Показать ещё» reads below it. Taken after the ban list, it
   * would skip an offer whenever a hidden one tops the page (audit, finding 69).
   */
  top?: number
}

function page(value: unknown): OfferPage {
  const all = txs(value)
  const top = Number(all[0]?.height)
  return { offers: offers(value), received: all.length, top: top > 0 ? top : undefined }
}

export interface BarteronApiOptions {
  /** The Brighteon build limits language and region. */
  brighteon?: boolean
  /** Turns geohash prefixes into ones inside the allowed region (Brighteon). */
  limitLocation?: (location: string[]) => string[]
  /** Told after every node request whether it answered («Нет связи с сетью»). */
  onRpc?: (answered: boolean) => void
}

export class BarteronApi {
  constructor(
    private readonly sdk: BarteronHost,
    private readonly options: BarteronApiOptions = {}
  ) {}

  private async rpc<T>(method: string, parameters: unknown[]): Promise<T> {
    try {
      // Options even when empty: the previous Bastyon fails every request without them.
      const result = await this.sdk.rpc<T>(method, parameters, {})
      this.options.onRpc?.(true)
      return result
    } catch (error) {
      this.options.onRpc?.(nodeAnswered(error))
      throw error
    }
  }

  /** The ban list loads alongside the request: results are filtered by it. */
  private async call<T>(method: string, parameters: unknown[]): Promise<T> {
    const [result] = await Promise.all([this.rpc<T>(method, parameters), loadBanList()])
    return result
  }

  /** Brighteon: English offers in Canada and the USA only (old `setupRequestForBrighteon`). */
  private scoped<T extends { lang?: string; location?: string[] }>(request: T): T | null {
    if (!this.options.brighteon) return request
    const location = this.options.limitLocation?.(request.location ?? []) ?? request.location ?? []
    if (!location.length) return null
    return { ...request, lang: 'en-US', location }
  }

  /** One page of the feed. `received` counts banned offers too: the page was full even if some were hidden. */
  async feedPage(request: FeedRequest): Promise<OfferPage> {
    const scoped = this.scoped(request)
    if (!scoped) return { offers: [], received: 0 }
    return page(await this.call('getbarteronfeed', [scoped]))
  }

  async feed(request: FeedRequest): Promise<Offer[]> {
    return (await this.feedPage(request)).offers
  }

  async groups(request: GroupsRequest): Promise<OfferGroup[]> {
    const scoped = this.scoped(request)
    if (!scoped) return []
    const result = await this.call<unknown>('getbarterongroups', [scoped])
    return asArray(result).flatMap((item): OfferGroup[] =>
      isJsonObject(item) && typeof item.location === 'string'
        ? [{ location: item.location, count: Number(item.count) || 0 }]
        : []
    )
  }

  async dealsPage(request: DealsRequest): Promise<OfferPage> {
    const scoped = this.scoped(request)
    if (!scoped) return { offers: [], received: 0 }
    return page(
      await this.call('getbarterondeals', [
        { ...scoped, myTags: scoped.myTags.map(Number), theirTags: scoped.theirTags.map(Number) },
      ])
    )
  }

  async deals(request: DealsRequest): Promise<Offer[]> {
    return (await this.dealsPage(request)).offers
  }

  async complexDeals(request: ComplexDealsRequest): Promise<ComplexDeal[]> {
    const scoped = this.scoped(request)
    if (!scoped) return []
    const result = await this.call<unknown>('getbarteroncomplexdeals', [
      { ...scoped, myTag: Number(scoped.myTag), theirTags: scoped.theirTags.map(Number) },
    ])
    return asArray(result).flatMap((item): ComplexDeal[] => {
      if (!isJsonObject(item) || !isTx(item.target)) return []
      const target = parseOffer(item.target)
      const intermediates = txs(item.intermediates).map((tx) => parseOffer(tx))
      if ([target, ...intermediates].some((o) => isBanned(o.address))) return []
      return [{ target, intermediates }]
    })
  }

  async offersByAddress(address: string): Promise<Offer[]> {
    if (!address) return []
    return offers(await this.call('getbarteronoffersbyaddress', [address]))
  }

  /**
   * Latest versions of offers by their ids, in the order asked. `withBanned`
   * — for safe deals only: a seller banned in the middle of a deal must not
   * leave the guarantor with the buyer's money and no page (the old deal page
   * did not filter either).
   */
  async offersByIds(ids: readonly string[], { withBanned = false } = {}): Promise<Offer[]> {
    // Ids come from links too, and a batch asks for several offers at once:
    // one that cannot be an offer is not sent along with the others.
    const valid = ids.filter(isTxid)
    if (!valid.length) return []
    // A valid empty batch removes stale saved IDs. Never prune on a malformed batch.
    const batch = await this.call<unknown>('getbarteronoffersbyroottxhashes', [valid])
    const requested = new Set(valid)
    if (
      !Array.isArray(batch) ||
      !batch.every(
        (row) =>
          isTx(row) &&
          isTxid(row.hash) &&
          requested.has(row.s2 ?? row.hash) &&
          (row.type === TX_TYPE.contentDelete ||
            (row.type === TX_TYPE.offer &&
              typeof row.s1 === 'string' &&
              !!row.s1 &&
              isJsonObject(row.p)))
      )
    )
      throw new Error('invalid_offer_batch')
    const found = offers(batch, withBanned)
    const position = new Map(ids.map((id, i) => [id, i]))
    return found.sort(
      (a, b) => (position.get(a.hash ?? '') ?? Infinity) - (position.get(b.hash ?? '') ?? Infinity)
    )
  }

  async offerDetails(request: OfferDetailsRequest): Promise<OfferDetails> {
    const empty: OfferDetails = { scores: [], reviews: [], commentScores: [], accounts: [] }
    if (!request.offerIds.length) return empty
    const result = await this.call<unknown>('getbarteronoffersdetails', [
      {
        includeAccounts: true,
        includeScores: true,
        includeComments: true,
        includeCommentScores: true,
        ...request,
      },
    ])
    if (!isJsonObject(result)) return empty
    return {
      scores: txs(result.offerScores)
        .map((tx) => parseScore(tx))
        .filter((s): s is OfferScore => !!s),
      reviews: txs(result.comments)
        .map((tx) => parseReview(tx))
        .filter((r): r is Review => !!r && !isBanned(r.address))
        .sort((a, b) => a.time - b.time),
      commentScores: txs(result.commentScores),
      accounts: txs(result.accounts).map((tx) => parseAccount(tx)),
    }
  }

  /** Barteron profiles; an address without one is simply missing from the answer. */
  async accounts(addresses: readonly string[]): Promise<BarteronAccount[]> {
    if (!addresses.length) return []
    return txs(await this.call('getbarteronaccounts', [addresses])).map((tx) => parseAccount(tx))
  }

  /** Bastyon names and avatars (short form, like bastyon-nextgen asks). */
  async userProfiles(addresses: readonly string[]): Promise<UserProfile[]> {
    if (!addresses.length) return []
    const result = await this.call<unknown>('getuserprofile', [addresses, '1'])
    return asArray(result).flatMap((raw) => {
      const profile = isJsonObject(raw) ? parseUserProfile(raw) : null
      return profile ? [profile] : []
    })
  }

  /**
   * Transfers `from` → `to` with exactly this OP_RETURN script, from the
   * height given. The node lists only transfers already in a block
   * (pocketnet.core ExplorerRepository::GetFromToTransactions). Asked with
   * `sdk.rpc`: the host action `get.fromToTransactions` of bastyon-nextgen
   * refuses a script (HOST-TASKS.md, item 6).
   */
  async transfers(
    from: string,
    to: string,
    opReturn: string,
    fromHeight: number
  ): Promise<DealTransfer[]> {
    const rows = await this.rpc('getfromtotransactions', [from, to, fromHeight, opReturn])
    if (!Array.isArray(rows)) throw new Error('invalid_transfers')
    const parsed = parseTransfers(rows, { from, to, opReturn })
    if (
      rows.length &&
      rows.some(
        (row) =>
          !isJsonObject(row) ||
          !parsed.some(
            (t) =>
              t.txid === row.hash &&
              t.height === Number(row.height) &&
              Math.round(t.amount * 1e8) === Number(row.amount)
          )
      )
    )
      throw new Error('invalid_transfers')
    return parsed
  }

  /** Height of the last block (`getnodeinfo`). */
  async chainHeight(): Promise<number> {
    const info = await this.rpc<unknown>('getnodeinfo', [])
    const body = isJsonObject(info) && isJsonObject(info.data) ? info.data : info
    const block = isJsonObject(body) ? body.lastblock : null
    const height = isJsonObject(block) ? Number(block.height) : NaN
    if (!Number.isSafeInteger(height) || !(height > 0)) throw new Error('getnodeinfo: no height')
    return height
  }
}

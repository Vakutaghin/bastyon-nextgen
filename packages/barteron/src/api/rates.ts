import { marketFetch } from '../runtime/context'
/**
 * PKOIN rates, as in the old app (`loadCurrencyRates`):
 * 1. coingecko gives PKOIN in every currency it knows;
 * 2. NBRB gives the official USD quote for BYN.
 * 3. CryptoCompare can supply the remaining cross rates through USD.
 *
 * Outside services: requests go through the Bastyon fetch tunnel when the
 * host enables it. When rates fail, the price stays in PKOIN and the page says
 * the rate did not load (principle 04).
 */

import type { Money } from '../components/offer/types'
import { CURRENCY_SYMBOLS } from '../lib/format'

export interface Currency {
  code: string
  symbol: string
  /** Shown first for this interface language. */
  locale?: 'ru' | 'en'
}

/** Same list and order as the old app (`src/i18n/index.js`, `currencies`). */
export const CURRENCIES: readonly Currency[] = [
  { code: 'USD', symbol: CURRENCY_SYMBOLS.USD, locale: 'en' },
  { code: 'EUR', symbol: CURRENCY_SYMBOLS.EUR, locale: 'en' },
  { code: 'RUB', symbol: CURRENCY_SYMBOLS.RUB, locale: 'ru' },
  { code: 'BYN', symbol: CURRENCY_SYMBOLS.BYN, locale: 'ru' },
  { code: 'UAH', symbol: CURRENCY_SYMBOLS.UAH, locale: 'ru' },
  { code: 'KZT', symbol: CURRENCY_SYMBOLS.KZT, locale: 'ru' },
]

/** Currencies of the interface language first, the rest after (old `currencies.sort`). */
export function currenciesFor(locale: string): Currency[] {
  return [
    ...CURRENCIES.filter((c) => c.locale === locale),
    ...CURRENCIES.filter((c) => c.locale !== locale),
  ]
}

/** Before the user picks one: the first currency for the language. */
export const defaultCurrency = (locale: string): string => currenciesFor(locale)[0]!.code

/** Price of one PKOIN by currency code. */
export type Rates = Readonly<Record<string, number>>

import { GECKO as COINGECKO, CROSS as CRYPTOCOMPARE, USD_BYN } from './resources'
const PKOIN_ID = 'pocketcoin'
const TIMEOUT_MS = 15_000

type Fetch = typeof fetch

async function getJson(url: string, fetcher: Fetch): Promise<unknown> {
  // Not AbortSignal.timeout: Safari 15 lacks it.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetcher(url, { signal: controller.signal })
    if (!response.ok) throw new Error(`rates_${response.status}`)
    return await response.json()
  } catch (error) {
    if (controller.signal.aborted && (error as Error)?.name === 'AbortError')
      throw Object.assign(new Error('rates_timeout'), { cause: error })
    throw error
  } finally {
    clearTimeout(timer)
  }
}

const positive = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null

/** A JSON object (a list too: it has no currency keys) as is; a string, `null` — empty. */
const plain = (value: unknown): Record<string, unknown> =>
  !!value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

export async function fetchRates(
  codes: readonly string[] = CURRENCIES.map((c) => c.code),
  fetcher: Fetch = marketFetch()
): Promise<Rates> {
  const gecko = await getJson(
    `${COINGECKO}?${new URLSearchParams({ ids: PKOIN_ID, vs_currencies: codes.join(',').toLowerCase() })}`,
    fetcher
  )
  // Only the currencies asked for: an answer of another shape gives nothing, not junk keys.
  const raw = plain(plain(gecko)[PKOIN_ID])
  const rates: Record<string, number> = {}
  for (const code of codes) {
    const rate = positive(raw[code.toLowerCase()])
    if (rate) rates[code] = rate
  }

  const usd = rates.USD
  // CryptoCompare requires an API key. Prefer the official BYN per USD quote.
  if (usd && codes.includes('BYN') && !rates.BYN) {
    try {
      const quote = plain(await getJson(USD_BYN, fetcher))
      const scale = positive(quote.Cur_Scale)
      const official = positive(quote.Cur_OfficialRate)
      if (quote.Cur_Abbreviation === 'USD' && scale && official) {
        const rate = positive(Number(((usd * official) / scale).toFixed(6)))
        if (rate) rates.BYN = rate
      }
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') throw error
      // A partial response still gives prices in the other currencies.
    }
  }
  const missing = codes.filter((code) => !rates[code])
  if (usd && missing.length) {
    try {
      const cross = plain(
        await getJson(
          `${CRYPTOCOMPARE}?${new URLSearchParams({ fsym: 'USD', tsyms: missing.join(',') })}`,
          fetcher
        )
      )
      for (const code of missing) {
        const perUsd = positive(cross[code])
        const rate = perUsd && positive(Number((perUsd * usd).toFixed(6)))
        if (rate) rates[code] = rate
      }
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') throw error
      // Cross rates are a bonus: keep what coingecko gave.
    }
  }

  if (!Object.keys(rates).length) throw new Error('rates_empty')
  return rates
}

/** PKOIN price in the chosen currency; `null` when there is no rate for it. */
export function toEquivalent(
  priceCents: number,
  currency: string,
  rates: Rates | null | undefined
): Money | null {
  const rate = rates?.[currency]
  if (!rate || !currency) return null
  return { amount: (priceCents / 100) * rate, currency }
}

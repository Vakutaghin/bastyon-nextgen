import { ref, watch } from 'vue'
import { EXCHANGE_TAG } from '@/features/posts/validate-post'
import { PKOIN_EXCHANGE_APP_ID } from './pkoin-venues'
import type { RouteLocationRaw } from 'vue-router'
import {
  formatAmount,
  parseAmount,
  pkoinToUsd,
  PKOIN_DIGITS,
  usdToPkoin,
  USD_DIGITS,
} from './pkoin-calc'

export function useWalletBuy() {
  const exchangeAppRoute = `/app/${PKOIN_EXCHANGE_APP_ID}`
  const commerceRoute: RouteLocationRaw = {
    path: '/search',
    query: { q: `#${EXCHANGE_TAG}`, type: 'posts' },
  }

  function tabRoute(tab: string): RouteLocationRaw {
    return { name: 'wallets', query: { tab } }
  }

  // Калькулятор: правится одно поле — пересчитывается другое. Сменился курс —
  // пересчитывается то, что не вводили руками.
  const DEFAULT_PKOIN = 100
  const price = ref<number | null>(null)
  const pkoinInput = ref(String(DEFAULT_PKOIN))
  const usdInput = ref('')
  let lastEdited: 'pkoin' | 'usd' = 'pkoin'

  function recalc(): void {
    const p = price.value
    if (!p) return
    if (lastEdited === 'pkoin') {
      const n = parseAmount(pkoinInput.value)
      usdInput.value = n === null ? '' : formatAmount(pkoinToUsd(n, p), USD_DIGITS)
    } else {
      const n = parseAmount(usdInput.value)
      pkoinInput.value = n === null ? '' : formatAmount(usdToPkoin(n, p), PKOIN_DIGITS)
    }
  }

  function onPkoinInput(e: Event): void {
    pkoinInput.value = (e.target as HTMLInputElement).value
    lastEdited = 'pkoin'
    recalc()
  }

  function onUsdInput(e: Event): void {
    usdInput.value = (e.target as HTMLInputElement).value
    lastEdited = 'usd'
    recalc()
  }

  watch(price, recalc)

  return {
    exchangeAppRoute,
    commerceRoute,
    tabRoute,
    price,
    pkoinInput,
    usdInput,
    onPkoinInput,
    onUsdInput,
  }
}

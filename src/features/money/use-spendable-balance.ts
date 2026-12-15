import { computed, ref, watch, onScopeDispose } from 'vue'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { fromSatoshis } from '@/blockchain/constants/transactions'
import {
  getUnspents,
  filterAvailableUnspents,
} from '@/blockchain/core/transactions/unspents-manager'
import { parseTxUnspentResponse } from './parse-tx-unspent'
import { formatPkoinAmount } from '@/helpers/common/pkoin-formatter'

export function useSpendableBalance(enabled: () => boolean) {
  const auth = useAuthStore()
  const balance = ref<number | null>(null)
  const failed = ref(false)
  const formattedBalance = computed(() =>
    balance.value === null ? '' : formatPkoinAmount(balance.value, 8)
  )
  let generation = 0
  async function reload() {
    const request = ++generation
    const address = auth.getUserAddress
    balance.value = null
    failed.value = false
    if (!enabled() || !address) return
    try {
      const coins = await getUnspents(address, 1, 9999999)
      if (request !== generation) return
      if (!Array.isArray(coins) || coins.some((u) => !Number.isFinite(u?.amount) || u.amount < 0))
        throw new Error('Invalid unspent amount')
      const sat = parseTxUnspentResponse(filterAvailableUnspents(coins, false))
      if (sat === null) throw new Error('Invalid balance')
      balance.value = fromSatoshis(sat)
    } catch {
      if (request === generation) failed.value = true
    }
  }
  watch([enabled, () => auth.getUserAddress], reload, { immediate: true, flush: 'sync' })
  onScopeDispose(() => {
    generation++
  })
  return { balance, formattedBalance, failed, reload }
}

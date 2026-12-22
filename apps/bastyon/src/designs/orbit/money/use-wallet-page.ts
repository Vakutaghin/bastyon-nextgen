import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeftRight, History, ChartNoAxesCombined, Coins, Wallet } from '@lucide/vue'
import { useAuthStore } from '@/blockchain'

export const walletTabs = [
  { id: 'balances', label: 'tabBalances', icon: Wallet },
  { id: 'transfers', label: 'tabTransfers', icon: ArrowLeftRight },
  { id: 'history', label: 'tabHistory', icon: History },
  { id: 'earnings', label: 'tabEarnings', icon: Coins },
  { id: 'buy', label: 'tabBuySell', icon: ChartNoAxesCombined },
] as const

export function useWalletPage() {
  const auth = useAuthStore()
  const router = useRouter()
  const route = useRoute()
  const owner = computed(() => (auth.isUserAuthenticated ? auth.getUserAddress : null))
  const active = computed(() => walletTabs.find((x) => x.id === route.query.tab)?.id ?? 'balances')
  watch(
    owner,
    (address) => {
      if (!address) void router.replace('/')
    },
    { immediate: true }
  )
  function tabLink(id: string) {
    return { name: 'wallets', query: { ...route.query, tab: id === 'balances' ? undefined : id } }
  }
  return { owner, active, tabLink }
}

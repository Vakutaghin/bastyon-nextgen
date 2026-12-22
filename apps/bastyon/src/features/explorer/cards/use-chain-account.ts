import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import { type RouteLocationRaw } from 'vue-router'
import { classifyWalletTx } from '@/features/money/classify-tx'
import { fetchAddressTxPage, startAddressTxCursor } from '@/helpers/explorer/address-transactions'
import { getExplorerRpcConfig } from '@/composables/use-explorer-preferred-node'
import { extractErrorMessage } from '@/helpers/common/extract-error-message'
import { userName } from '@/services/user-names'
import { CHAIN_LINK_KEY } from './chain-link'
import { chatKeyCount, fetchAccount, fetchEarnings, flagCount } from './chain-info-data'

export function useChainAccount(p: { address: string }) {
  const { t } = useI18n()
  const openInChainModal = inject(CHAIN_LINK_KEY, null)

  // Технический placeholder (em-dash) — не локализуется.
  const EM_DASH = '—'
  /** Значки, для которых есть подписи (profile.badges). */
  const KNOWN_BADGES = new Set(['verified', 'established', 'moderator', 'shark'])
  const RECENT_TX = 10

  const address = computed(() => p.address)

  const {
    data: account,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['explorer', 'chain-info', 'account', address] as const,
    queryFn: () => fetchAccount(p.address),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })

  const { data: recentTxs, isLoading: txLoading } = useQuery({
    queryKey: ['explorer', 'chain-info', 'recent-tx', address] as const,
    queryFn: async () =>
      (
        await fetchAddressTxPage(
          p.address,
          startAddressTxCursor(),
          { pageSize: RECENT_TX },
          getExplorerRpcConfig()
        )
      ).txs,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })

  const { data: earningsData } = useQuery({
    queryKey: ['explorer', 'chain-info', 'earnings', address] as const,
    queryFn: () => fetchEarnings(p.address),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  })
  const earnings = computed(() => earningsData.value ?? null)

  const recent = computed(() => {
    const mine = new Set([p.address])
    return (recentTxs.value ?? []).map((tx) => ({ tx, move: classifyWalletTx(tx, mine) }))
  })

  const profile = computed(() => account.value?.profile ?? null)
  const isDeleted = computed(() => {
    const d = profile.value?.deleted
    return d === true || d === 'true'
  })
  const displayName = computed(() =>
    profile.value ? userName(p.address, profile.value) : t('chainInfo.noProfile')
  )
  const badges = computed(() =>
    (profile.value?.badges ?? account.value?.state?.badges ?? []).filter((b) => KNOWN_BADGES.has(b))
  )
  const registeredAt = computed(
    () => account.value?.registration?.time || profile.value?.regdate || 0
  )
  const keyCount = computed(() => chatKeyCount(profile.value))
  const flags = computed(() => flagCount(profile.value?.flags))
  const bans = computed(() => Object.keys(profile.value?.bans ?? {}).length)
  const hasEarnings = computed(() => {
    const e = earnings.value
    return !!e && e.lottery + e.donation + e.transfer > 0
  })

  const errorMessage = computed(() =>
    error.value
      ? t('chainInfo.loadFailed', { msg: extractErrorMessage(error.value) })
      : t('chainInfo.notFound')
  )

  function txRoute(txid: string): RouteLocationRaw {
    return { name: 'explorer-tx', params: { txid } }
  }

  function openTx(txid: string): void {
    openInChainModal?.({ kind: 'tx', txid })
  }

  return {
    t,
    EM_DASH,
    isLoading,
    error,
    errorMessage,
    txRoute,
    address,
    account,
    txLoading,
    earnings,
    recent,
    profile,
    isDeleted,
    displayName,
    badges,
    registeredAt,
    keyCount,
    flags,
    bans,
    hasEarnings,
    openTx,
  }
}

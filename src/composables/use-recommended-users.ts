/**
 * Рекомендованные пользователи для подписки (правый сайдбар).
 *
 * Источник (сверено с legacy `components/recommendedusers` + `js/satolist.js`):
 *   - авторизован → `getrecommendedaccountbyaddress([address, '', [], lang, count])`
 *     (персонализировано);
 *   - аноним → `gettopaccounts([0, count, lang, [], [], '', [], depth])` (топ-аккаунты).
 * Элементы ответа: `{ address, name, i, subscribers_count }`.
 * Если нода не дала подходящих рекомендаций, используем общий рейтинг страницы /top.
 */

import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { rpcCall } from '@/helpers/api/request'
import { rpcEndpoints } from '@/helpers/api/rpc-endpoints'
import { resolveAvatarUrl } from '@/helpers/common/avatar-resolver'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { useUIStore } from '@/stores/ui-store'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { useTopAccountsStore } from '@/stores/top-accounts-store'

/** depth для gettopaccounts (legacy-дефолт). */
const TOP_ACCOUNTS_DEPTH = 10000

export interface RecommendedUser {
  address: string
  name: string
  avatar: string | null
  subscribersCount: number
}

type RawAccount = {
  address?: string
  name?: string
  i?: string
  subscribers_count?: number | string
}

/**
 * @param limit сколько показать (запрашиваем с запасом, т.к. часть отфильтруется).
 */
export function useRecommendedUsers(limit = 8) {
  const authStore = useAuthStore()
  const uiStore = useUIStore()
  const relations = useUserRelationsStore()
  const top = useTopAccountsStore()
  const route = useRoute()
  const onTop = computed(() => route.name === 'top-accounts')

  const address = computed<string | null>(() => authStore.getUserAddress ?? null)
  const lang = computed(() => uiStore.contentLanguage)
  const fetchCount = limit + 12

  const {
    data,
    isLoading: loadingRecommendations,
    error,
  } = useQuery<RawAccount[]>({
    queryKey: computed(() => ['recommended-users', address.value, lang.value, fetchCount]),
    queryFn: () => {
      const params = address.value
        ? {
            method: rpcEndpoints.getRecommendedAccountByAddress,
            parameters: [address.value, '', [], lang.value, fetchCount],
            options: { auth: false },
          }
        : {
            method: rpcEndpoints.getTopAccounts,
            parameters: [0, fetchCount, lang.value, [], [], '', [], TOP_ACCOUNTS_DEPTH],
            options: { auth: false },
          }
      return rpcCall<RawAccount[]>(params)
    },
    // При ошибке RPC сразу переходим к рейтингу по репутации.
    retry: false,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  })

  function eligible(addr: string) {
    return addr !== address.value && !relations.isSubscribed(addr) && !relations.isBlocked(addr)
  }

  const recommendations = computed<RecommendedUser[]>(() => {
    const raw = data.value
    const list: RawAccount[] = Array.isArray(raw)
      ? raw
      : Array.isArray((raw as { data?: RawAccount[] } | null)?.data)
        ? (raw as { data: RawAccount[] }).data
        : []

    const seen = new Set<string>()
    const out: RecommendedUser[] = []
    for (const item of list) {
      const addr = item?.address
      if (typeof addr !== 'string' || !addr) continue
      if (seen.has(addr) || !eligible(addr)) continue
      seen.add(addr)
      out.push(toUser(addr, item))
      if (out.length >= limit) break
    }
    return out
  })

  // На самой странице топа не дублируем ее содержимое в боковой панели.
  const showingTop = computed(
    () => !onTop.value && !loadingRecommendations.value && !recommendations.value.length
  )
  watch(
    showingTop,
    (needed) => {
      if (needed) void top.load()
    },
    { immediate: true }
  )

  // Фильтруем до ограничения, чтобы после подписки освободившееся место
  // занял следующий автор. Имена запрашиваем только для видимых строк.
  const ranked = computed(() => {
    if (!showingTop.value) return []
    const addresses: string[] = []
    for (const entry of top.entries) {
      if (eligible(entry.address)) addresses.push(entry.address)
      if (addresses.length >= limit) break
    }
    return addresses
  })
  const loadingProfiles = ref(false)
  watch(
    ranked,
    async (addresses, _, onCleanup) => {
      let current = true
      onCleanup(() => {
        current = false
      })
      loadingProfiles.value = addresses.length > 0
      if (addresses.length) await top.ensureProfiles(addresses)
      if (current) loadingProfiles.value = false
    },
    { immediate: true }
  )

  const users = computed(() => {
    if (!showingTop.value) return recommendations.value
    return ranked.value.flatMap((addr) => {
      const profile = top.profiles[addr]
      return profile ? [toUser(addr, profile)] : []
    })
  })
  const isLoading = computed(
    () =>
      loadingRecommendations.value ||
      (showingTop.value &&
        !users.value.length &&
        (top.status === 'loading' || loadingProfiles.value))
  )
  return { users, isLoading, error, showingTop, onTop }
}

function toUser(address: string, account: RawAccount): RecommendedUser {
  const subscribers = Number(account.subscribers_count ?? 0)
  return {
    address,
    name: account.name?.trim() || address.slice(0, 8) + '…',
    avatar: resolveAvatarUrl(account) ?? null,
    subscribersCount: Number.isFinite(subscribers) ? subscribers : 0,
  }
}

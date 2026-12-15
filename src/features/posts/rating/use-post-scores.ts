import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { resolveAvatarUrl } from '@/helpers/common/avatar-resolver'
import {
  fetchPostScores,
  scoreDistribution,
  sortPostScores,
  withOwnScore,
} from '@/services/post-scores'
export function usePostScores(props: { open: boolean; txid: string; userVote?: number }) {
  const { t } = useI18n()
  const authStore = useAuthStore()
  const relations = useUserRelationsStore()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: computed(() => ['post-scores', props.txid]),
    queryFn: () => fetchPostScores(props.txid),
    enabled: computed(() => props.open && !!props.txid),
    staleTime: 60_000,
  })

  const rows = computed(() => {
    const address = authStore.getUserAddress || ''
    const profile = authStore.getUserProfile
    const own =
      address && props.userVote
        ? {
            address,
            name: profile?.name || address,
            avatar: resolveAvatarUrl(profile) ?? null,
            value: props.userVote,
          }
        : null
    return sortPostScores(withOwnScore(data.value ?? [], own), (a) => relations.isSubscribed(a))
  })

  const shares = computed(() => scoreDistribution(rows.value))

  const title = computed(() =>
    rows.value.length ? t('postScores.titleCount', { n: rows.value.length }) : t('postScores.title')
  )

  return { rows, shares, title, isLoading, isError, refetch }
}

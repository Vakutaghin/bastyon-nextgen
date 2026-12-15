import { useRouter } from 'vue-router'
import { userMarkOf } from '@/services/user-marks'
import { userMark } from '@/helpers/profile/user-mark'
import { useElementRef } from '@/services/layers/trigger'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { useRelationActions } from '@/composables/use-relation-actions'
import { useLoadMoreSentinel } from '@/composables/use-load-more-sentinel'
import { useTopAccountsStore } from '@/stores/top-accounts-store'
import type { DialogOptions } from '@/services/dialog-types'
import { resolveAvatarUrl } from '@/helpers/common/avatar-resolver'
import { formatTopCount, registrationYear } from '@/helpers/common/top-format'
import { filterTop, normalizeTopQuery } from './top-filter'

const PAGE = 30

export function useTopAccounts(
  ask?: (options: DialogOptions) => void,
  initial = { query: '', limit: PAGE }
) {
  const { t } = useI18n()
  const router = useRouter()
  const store = useTopAccountsStore()
  const authStore = useAuthStore()
  const myAddress = computed(() => authStore.getUserAddress ?? '')

  const relations = useUserRelationsStore()

  const { toggleFollow, confirmUnblock } = useRelationActions(ask)

  const query = ref(initial.query)
  const filtering = computed(() => normalizeTopQuery(query.value) !== '')
  const found = computed(() =>
    filterTop(store.entries, (address) => store.profiles[address]?.name, query.value)
  )
  /** Ищем, а имена всех ещё грузятся: найденное может прибавиться. */
  const namesLoading = ref(false)
  const namesPending = computed(() => filtering.value && namesLoading.value)

  const limit = ref(initial.limit)
  const shown = computed(() => found.value.slice(0, limit.value))

  void store.load()
  const namesFailed = ref(false)
  const retry = ref(0)
  function retryNames() {
    retry.value++
  }
  watch(query, () => {
    limit.value = PAGE
  })

  // Без фильтра нужны только показанные строки. При поиске запрашиваем
  // весь список один раз, даже если пользователь продолжает печатать.
  const needed = computed(() => (filtering.value ? store.entries.length : limit.value))
  watch(
    [() => store.entries, needed, retry],
    async ([entries, count], _, onCleanup) => {
      let current = true
      onCleanup(() => {
        current = false
      })
      namesFailed.value = false
      namesLoading.value = true
      const ok = await store.ensureProfiles(entries.slice(0, count).map((e) => e.address))
      if (!current) return
      namesFailed.value = !ok
      namesLoading.value = false
    },
    { immediate: true }
  )

  const { el: sentinelRef, setRef: setSentinel } = useElementRef()
  useLoadMoreSentinel(
    sentinelRef,
    () => {
      limit.value += PAGE
    },
    '600px 0px'
  )

  // --- Строка ---
  /** Подписаться можно на всех, кроме себя, и только войдя. */
  function canFollow(address: string): boolean {
    return authStore.isUserAuthenticated && !!myAddress.value && address !== myAddress.value
  }

  /** Транзакция идёт или подписки ещё не пришли с ноды. */
  function followBusy(address: string): boolean {
    return relations.isSubscribePending(address) || !relations.isSubscriptionKnown(address)
  }

  function followLabel(address: string): string {
    if (!relations.isSubscriptionKnown(address)) return t('relations.loading')
    return relations.isSubscribed(address)
      ? t('subscriptions.subscribed')
      : t('subscriptions.subscribe')
  }

  function nameOf(address: string): string {
    return store.profiles[address]?.name || `${address.slice(0, 8)}…`
  }

  // Пока нет профиля, проверяем только адрес. Иначе получение значка
  // через user-names запускает вторую загрузку тех же профилей.
  function markOf(address: string) {
    const profile = store.profiles[address]
    return profile ? userMarkOf(address, profile) : userMark(null, address)
  }

  function avatarOf(address: string): string | undefined {
    const profile = store.profiles[address]
    return profile ? (resolveAvatarUrl(profile) ?? undefined) : undefined
  }

  function profilePath(address: string): string {
    const name = store.profiles[address]?.name
    // Имя может совпасть с адресом раздела (например, help).
    if (name) {
      const path = '/' + encodeURIComponent(name.toLowerCase())
      if (router.resolve(path).name === 'profile') return path
    }
    return '/' + address
  }

  /** «С 2019 · 1,2 тыс. подписчиков · 56 постов». */
  function metaOf(address: string): string {
    const profile = store.profiles[address]
    if (!profile) return ''
    const parts: string[] = []
    const year = registrationYear(profile.regdate)
    if (year) parts.push(t('topAccounts.since', { year }))
    const subscribers = profile.subscribers_count ?? 0
    parts.push(
      t('topAccounts.subscribers', { n: formatTopCount(subscribers) }, pluralCount(subscribers))
    )
    const posts = profile.postcnt ?? 0
    parts.push(t('topAccounts.posts', { n: formatTopCount(posts) }, pluralCount(posts)))
    return parts.join(' · ')
  }

  /** Для «1,2 тыс.» форма слова — как у тысячи: «1,2 тыс. подписчиков», а не «подписчика». */
  function pluralCount(n: number): number {
    return n >= 1000 ? 1000 : n
  }

  return {
    store,
    relations,
    myAddress,
    toggleFollow,
    confirmUnblock,
    query,
    filtering,
    found,
    shown,
    limit,
    namesLoading,
    namesPending,
    namesFailed,
    retryNames,
    setSentinel,
    canFollow,
    followBusy,
    followLabel,
    nameOf,
    markOf,
    avatarOf,
    profilePath,
    metaOf,
  }
}

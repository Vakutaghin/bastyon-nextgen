import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useUserState } from '@/composables/use-user-profile'
import { useAuthStore } from '@/blockchain'
import { formatTopReputation } from '@/helpers/common/top-format'
import { userErrorText } from '@/helpers/common/user-error'

// Жалобы отправляются как отметки модерации. У старого complain другой лимит.
const items = {
  post: 'itemPost',
  video: 'itemVideo',
  audio: 'itemAudio',
  stream: 'itemStream',
  score: 'itemScore',
  comment: 'itemComment',
  comment_score: 'itemCommentScore',
  mod_flag: 'itemComplain',
  article: 'itemArticle',
}
type State = Record<string, unknown>

export function ownLimits(raw: unknown, owner: string): State | null {
  if (!owner) return null
  const entries = (Array.isArray(raw) ? raw : [raw]).filter(
    (item): item is State => !!item && typeof item === 'object' && !Array.isArray(item)
  )
  return (
    entries.find((item) => item.address === owner) ??
    (entries.length === 1 && !entries[0]?.address ? (entries[0] ?? null) : null)
  )
}

function numeric(value: unknown) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}
function count(value: unknown) {
  const n = numeric(value)
  return n !== null && Number.isSafeInteger(n) && n >= 0 ? n : null
}

export function limitSummary(state: State | null) {
  const rows = Object.entries(items)
    .filter(
      ([key]) => key !== 'stream' || state?.stream_spent != null || state?.stream_unspent != null
    )
    .map(([key, label]) => {
      // Core возвращает разность лимита и расхода. При снижении статуса
      // она может быть отрицательной до выхода старых действий из окна.
      const remaining = numeric(state?.[key + '_unspent'])
      const spent = count(state?.[key + '_spent'])
      const total = remaining !== null && spent !== null ? count(remaining + spent) : null
      const unspent = remaining !== null && remaining < 0 && total !== null ? 0 : count(remaining)
      return {
        key,
        labelKey: 'limits.' + label,
        unspent,
        spent,
        total,
        reached: unspent === 0 && !!spent,
      }
    })
  const reputation = numeric(state?.reputation)
  // Pocketnet Core, GetAccountMode. Для подсказки важен режим, рассчитанный
  // нодой для ее сети. Старая проверка canincrease использует другие пороги.
  const mode = count(state?.mode)
  const trial = mode === null ? state?.trial === true : mode === 0
  const status =
    mode === 2
      ? 'statusPro'
      : trial
        ? 'statusTrial'
        : mode === 1 || state?.trial === false
          ? 'statusTop'
          : null
  const showCta = trial && rows.some((row) => row.reached && row.key !== 'mod_flag')
  return { rows, reputation, status, showCta }
}

export function useAccountLimits(standalone = false) {
  const { t } = useI18n()
  const auth = useAuthStore()
  const router = useRouter()
  const { data, isLoading, isError, error, refetch, isFetching } = useUserState()
  const owner = computed(() => (auth.isUserAuthenticated ? auth.getUserAddress || '' : ''))
  // В основном клиенте за доступ отвечает роутер, за смену аккаунта -
  // useAccountSwitchReset. Во время входа адрес временно пуст, и второй
  // переход на ленту мешает WebKit загрузить ее модуль.
  if (standalone) {
    watch(
      owner,
      (address) => {
        if (!address) void router.replace('/')
      },
      { immediate: true }
    )
  }
  const state = computed(() => {
    if (!owner.value) return null
    const current =
      data.value?.result === 'success' ? ownLimits(data.value.data, owner.value) : null
    if (current) return current
    // Поле s обычного профиля содержит сайт, а не статус из getuserstate.
    const cached = auth.getUserState
    return cached?.address === owner.value ? cached : null
  })
  const summary = computed(() => limitSummary(state.value))
  const reputationValue = computed(() => {
    const { reputation } = summary.value
    return reputation === null ? null : formatTopReputation(reputation)
  })
  const statusValue = computed(() => {
    const key = summary.value.status
    if (key) return t('limits.' + key)
    const s = state.value?.s
    return typeof s === 'string' && s.trim() ? s : null
  })
  const limitRows = computed(() =>
    summary.value.rows.map((row) => ({ ...row, label: t(row.labelKey) }))
  )
  const hasAnyData = computed(
    () =>
      reputationValue.value !== null ||
      statusValue.value !== null ||
      limitRows.value.some((row) => row.unspent !== null || row.spent !== null)
  )
  const showLoading = computed(() => isLoading.value && !hasAnyData.value)
  const failure = computed(() =>
    isError.value || data.value?.result === 'error'
      ? userErrorText(error.value, t('limits.loadError'))
      : ''
  )
  const showCta = computed(() => summary.value.showCta)
  function refresh() {
    if (owner.value && !isFetching.value) void refetch()
  }
  function goToBuy() {
    if (!owner.value || !showCta.value) return
    void router.push({ name: 'wallets', query: { tab: 'buy' } })
  }
  return {
    t,
    limitRows,
    reputationValue,
    statusValue,
    hasAnyData,
    showLoading,
    failure,
    showCta,
    isFetching,
    refresh,
    goToBuy,
  }
}

import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActiveAddresses } from '@/composables/use-active-addresses'

export function useActiveRanking() {
  const { t } = useI18n()

  const TOP_SHORT = 10
  const TOP_FULL = 30

  const expanded = ref(false)
  const maxShown = TOP_FULL

  const { data, isLoading, error } = useActiveAddresses({ blockDepth: 50, txLimit: 100 })

  const addresses = computed(() => data.value?.addresses ?? [])
  const hasMore = computed(() => addresses.value.length > TOP_SHORT)

  const visibleAddresses = computed(() => {
    const n = expanded.value ? TOP_FULL : TOP_SHORT
    return addresses.value.slice(0, n)
  })

  const hint = computed(() => {
    const blocks = data.value?.blocksScanned ?? 0
    const txCount = data.value?.txCount ?? 0
    if (!blocks) return ''
    return t('explorerPage.topAddressesHint', { blocks, txCount: txCount.toLocaleString('en-US') })
  })

  function toggleShowAll() {
    expanded.value = !expanded.value
  }

  return { expanded, maxShown, isLoading, error, hasMore, visibleAddresses, hint, toggleShowAll, t }
}

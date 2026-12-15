import type { CountShare } from '@/services/network-map/network-stats'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCountryNames } from '@/features/explorer/network/use-country-names'

export function useCountries(
  p: {
    countries: { known: CountShare<string>[]; unknown: number }
    selected: string | null
    percent: (share: number) => string
  },
  emit: (e: 'select', code: string | null) => void
) {
  const { t } = useI18n()
  const { countryLabel } = useCountryNames()

  const LIMIT = 10
  const expanded = ref(false)
  const shown = computed(() =>
    expanded.value ? p.countries.known : p.countries.known.slice(0, LIMIT)
  )
  const maxShare = computed(() => p.countries.known[0]?.share || 1)

  function toggle(code: string): void {
    emit('select', p.selected === code ? null : code)
  }

  return { t, countryLabel, LIMIT, expanded, shown, maxShare, toggle }
}

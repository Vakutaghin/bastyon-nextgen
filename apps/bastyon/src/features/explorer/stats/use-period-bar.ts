import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, bcp47, type Locale } from '@/i18n'
import { GENESIS_MS } from './stats-period'
import { useStatsPeriod } from './use-stats-period'
import { useStatsSync } from './stats-sync'
export function usePeriodBar() {
  const { t, locale } = useI18n()
  const period = useStatsPeriod()
  period.refreshNow()

  const customOpen = ref(period.preset.value === 'custom')
  const sync = useStatsSync()

  const language = computed<Locale>(() =>
    (SUPPORTED_LOCALES as readonly string[]).includes(locale.value)
      ? (locale.value as Locale)
      : DEFAULT_LOCALE
  )

  const syncedLabel = computed(() =>
    sync.syncedAt.value
      ? new Intl.DateTimeFormat(bcp47(language.value), {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(sync.syncedAt.value)
      : ''
  )

  // Календари — в unix-секундах; «по» — последний день периода (его конец — уже
  // следующие сутки), не позже сегодня, не раньше «с».
  const GENESIS_SEC = Math.floor(GENESIS_MS / 1000)
  const fromSec = computed(() => Math.floor(period.range.value.from / 1000))
  const toSec = computed(() =>
    Math.floor(Math.max(period.range.value.from, period.range.value.to - 1) / 1000)
  )
  const nowSec = computed(() => Math.floor(Date.now() / 1000))

  function pick(edge: 'from' | 'to', value: number): void {
    if (!value) return
    const day = value * 1000
    if (edge === 'from') period.selectCustom(day, toSec.value * 1000)
    else period.selectCustom(fromSec.value * 1000, day)
  }
  return { t, period, customOpen, sync, syncedLabel, GENESIS_SEC, fromSec, toSec, nowSec, pick }
}

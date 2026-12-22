<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStatsCharts } from '@/features/explorer/stats/use-stats-charts'
import { ACTIVITY_SERIES } from '@/features/explorer/stats/stats-model'
import { formatValue } from '@/features/explorer/stats/chart-format'
import PeriodBar from './period-bar.vue'
import StatsChart from './stats-chart.vue'
const { t, locale } = useI18n()
const { period, stats, perDay, days, total, chart } = useStatsCharts()
const { points, series } = chart(ACTIVITY_SERIES)
const digits = computed(() => (perDay.value ? 1 : 0))
const subtitle = computed(() =>
  total.value
    ? t('explorerStats.activitySubtitle', {
        total: formatValue(total.value, locale.value),
        perDay: formatValue(days.value ? total.value / days.value : 0, locale.value),
      })
    : ''
)
</script>
<template>
  <StatsChart
    overview
    :title="t('explorerPage.statsTitle')"
    :subtitle="subtitle"
    :info="t('explorerStats.activityInfo')"
    :points="points"
    :series="series"
    kind="stack"
    :digits="digits"
    :granularity="period.granularity.value"
    :loading="stats.loading.value"
    :error="stats.error.value"
    @retry="stats.retry"
    :unit-hint="perDay ? t('explorerStats.perDay') : ''"
    ><PeriodBar
  /></StatsChart>
</template>

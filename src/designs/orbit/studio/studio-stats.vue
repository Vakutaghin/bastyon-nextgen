<script setup lang="ts">
import OrbitButton from '../controls/orbit-button.vue'
import OrbitLoader from '../loader/orbit-loader.vue'

import { SC_Panel } from './panel.styled'
import { formatCount, formatWatchTime } from '@/features/media/studio-format'
import StatsChart from './stats-chart.vue'
import { useStatsPanel, type StatsPanelProps } from '@/features/media/studio/use-stats-panel'
const props = defineProps<StatsPanelProps>()
const {
  t,
  stats,
  rangeOptions,
  chartTitle,
  seriesPoints,
  seriesValue,
  seriesTick,
  retentionPoints,
  percent,
  countries,
} = useStatsPanel(props)
</script>
<template>
  <SC_Panel>
    <div class="segments" role="group" :aria-label="t('mediaStudio.stats.periodLabel')">
      <OrbitButton
        v-for="opt in rangeOptions"
        :key="opt.value"
        :variant="stats.range.value === opt.value ? 'primary' : 'ghost'"
        :aria-pressed="stats.range.value === opt.value"
        @click="stats.range.value = opt.value"
        >{{ opt.label }}</OrbitButton
      >
    </div>
    <div v-if="stats.status.value === 'error'" class="error" role="alert">
      {{ t('mediaStudio.stats.failed') }}
      <OrbitButton variant="soft" @click="stats.load()">{{ t('mediaStudio.retry') }}</OrbitButton>
    </div>
    <OrbitLoader v-else-if="!stats.overall.value" />

    <div v-else :class="{ refreshing: stats.status.value === 'loading' }">
      <div class="metrics">
        <button
          type="button"
          :class="{ selected: stats.metric.value === 'viewers' }"
          :aria-pressed="stats.metric.value === 'viewers'"
          @click="stats.metric.value = 'viewers'"
        >
          <span>{{ t('mediaStudio.stats.viewers') }}</span>
          <strong>{{ formatCount(stats.overall.value.totalViewers) }}</strong>
        </button>
        <button
          type="button"
          :class="{ selected: stats.metric.value === 'aggregateWatchTime' }"
          :aria-pressed="stats.metric.value === 'aggregateWatchTime'"
          @click="stats.metric.value = 'aggregateWatchTime'"
        >
          <span>{{ t('mediaStudio.stats.watchTime') }}</span>
          <strong>{{ formatWatchTime(stats.overall.value.totalWatchTime) }}</strong>
        </button>
        <div>
          <span>{{ t('mediaStudio.stats.averageWatchTime') }}</span>
          <strong>{{ formatWatchTime(stats.overall.value.averageWatchTime) }}</strong>
        </div>
        <div>
          <span>{{ t('mediaStudio.stats.totalViews') }}</span>
          <strong>{{ views === null ? '—' : formatCount(views) }}</strong>
        </div>
      </div>

      <div v-if="stats.empty.value">{{ t('mediaStudio.stats.empty') }}</div>
      <template v-else>
        <section>
          <h3>{{ chartTitle }}</h3>
          <StatsChart
            kind="columns"
            :points="seriesPoints"
            :title="chartTitle"
            :column-label="t('mediaStudio.stats.columnTime')"
            :value-label="chartTitle"
            :format-value="seriesValue"
            :format-tick="seriesTick"
            :fractional="stats.metric.value === 'aggregateWatchTime'"
          />
        </section>

        <section v-if="retentionPoints.length > 1">
          <h3>{{ t('mediaStudio.stats.retention') }}</h3>
          <small>{{ t('mediaStudio.stats.retentionHint') }}</small>
          <StatsChart
            kind="line"
            :points="retentionPoints"
            :title="t('mediaStudio.stats.retention')"
            :column-label="t('mediaStudio.stats.columnMoment')"
            :value-label="t('mediaStudio.stats.columnRetention')"
            :format-value="percent"
            :format-tick="percent"
            :y-ticks="[0, 25, 50, 75, 100]"
          />
        </section>

        <section v-if="countries.length">
          <h3>{{ t('mediaStudio.stats.countries') }}</h3>
          <ul class="countries">
            <li v-for="country in countries" :key="country.key">
              <span>{{ country.name }}</span>
              <progress aria-hidden="true" :value="parseFloat(country.share)" max="100" />
              <strong>{{ formatCount(country.viewers) }}</strong>
            </li>
          </ul>
        </section>
      </template>
    </div>

    <small>{{ t('mediaStudio.stats.note') }}</small>
  </SC_Panel>
</template>

<template>
  <SC_Stats>
    <!-- Аналитика ролика, как в творческой студии YouTube: период сверху
         задаёт всё ниже; «Зрители» и «Время просмотра» переключают график. -->
    <SC_StatsBar>
      <Segmented
        v-model:value="stats.range.value"
        :options="rangeOptions"
        :aria-label="t('mediaStudio.stats.periodLabel')"
      />
    </SC_StatsBar>

    <SC_StatsNote v-if="stats.status.value === 'error'" class="error" role="alert">
      {{ t('mediaStudio.stats.failed') }}
      <Button size="small" @click="stats.load()">{{ t('mediaStudio.retry') }}</Button>
    </SC_StatsNote>
    <Spin v-else-if="!stats.overall.value" />

    <SC_StatsBody v-else :class="{ refreshing: stats.status.value === 'loading' }">
      <SC_Tiles>
        <SC_MetricTile
          type="button"
          :class="{ selected: stats.metric.value === 'viewers' }"
          :aria-pressed="stats.metric.value === 'viewers'"
          @click="stats.metric.value = 'viewers'"
        >
          <span>{{ t('mediaStudio.stats.viewers') }}</span>
          <strong>{{ formatCount(stats.overall.value.totalViewers) }}</strong>
        </SC_MetricTile>
        <SC_MetricTile
          type="button"
          :class="{ selected: stats.metric.value === 'aggregateWatchTime' }"
          :aria-pressed="stats.metric.value === 'aggregateWatchTime'"
          @click="stats.metric.value = 'aggregateWatchTime'"
        >
          <span>{{ t('mediaStudio.stats.watchTime') }}</span>
          <strong>{{ formatWatchTime(stats.overall.value.totalWatchTime) }}</strong>
        </SC_MetricTile>
        <SC_Tile>
          <span>{{ t('mediaStudio.stats.averageWatchTime') }}</span>
          <strong>{{ formatWatchTime(stats.overall.value.averageWatchTime) }}</strong>
        </SC_Tile>
        <SC_Tile>
          <span>{{ t('mediaStudio.stats.totalViews') }}</span>
          <strong>{{ views === null ? '—' : formatCount(views) }}</strong>
        </SC_Tile>
      </SC_Tiles>

      <SC_StatsNote v-if="stats.empty.value">{{ t('mediaStudio.stats.empty') }}</SC_StatsNote>
      <template v-else>
        <SC_StatsSection>
          <SC_StatsTitle>{{ chartTitle }}</SC_StatsTitle>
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
        </SC_StatsSection>

        <SC_StatsSection v-if="retentionPoints.length > 1">
          <SC_StatsTitle>{{ t('mediaStudio.stats.retention') }}</SC_StatsTitle>
          <SC_StatsHint>{{ t('mediaStudio.stats.retentionHint') }}</SC_StatsHint>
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
        </SC_StatsSection>

        <SC_StatsSection v-if="countries.length">
          <SC_StatsTitle>{{ t('mediaStudio.stats.countries') }}</SC_StatsTitle>
          <SC_Countries>
            <li v-for="country in countries" :key="country.key">
              <span>{{ country.name }}</span>
              <SC_CountryBar aria-hidden="true">
                <SC_CountryFill :share="country.share" />
              </SC_CountryBar>
              <strong>{{ formatCount(country.viewers) }}</strong>
            </li>
          </SC_Countries>
        </SC_StatsSection>
      </template>
    </SC_StatsBody>

    <SC_StatsHint>{{ t('mediaStudio.stats.note') }}</SC_StatsHint>
  </SC_Stats>
</template>

<script setup lang="ts">
import Segmented from '@/components/segmented'
import Spin from '@/components/spin'
import Button from '@/components/button'
import { formatCount, formatWatchTime } from '@/features/media/studio-format'
import StatsChart from './stats-chart.vue'
import {
  SC_Countries,
  SC_CountryBar,
  SC_CountryFill,
  SC_MetricTile,
  SC_Stats,
  SC_StatsBar,
  SC_StatsBody,
  SC_StatsHint,
  SC_StatsNote,
  SC_StatsSection,
  SC_StatsTitle,
  SC_Tile,
  SC_Tiles,
} from './video-stats-panel.styled'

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

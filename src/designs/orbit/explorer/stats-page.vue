<script setup lang="ts">
import { useExplorerWsUpdates } from '@/composables/use-explorer-ws-updates'
import { useStatistics } from '@/features/explorer/stats/use-statistics'
import ExplorerFrame from './explorer-frame.vue'
import StatsChart from './stats-chart.vue'
import PeriodBar from './period-bar.vue'
import ActivityHeatmap from './activity-heatmap.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import { SC_Card, SC_Columns } from './styled'
const { isConnected } = useExplorerWsUpdates()
const {
  t,
  perDay,
  activity,
  publications,
  engagement,
  transfers,
  common,
  perDayHint,
  activitySubtitle,
  transfersSubtitle,
  accounts,
  accountsSeries,
  accountsPoints,
  accountsSubtitle,
  chainSamples,
  emissionPoints,
  difficultyPoints,
  emissionSeries,
  difficultySeries,
  emissionSubtitle,
  cards,
} = useStatistics()
</script>

<template>
  <ExplorerFrame :connected="isConnected" v-slot="{ detailed }">
    <SC_Card class="hero" data-testid="chain-stats">
      <PeriodBar />
      <div class="facts totals">
        <div class="field" v-for="card in cards" :key="card.key">
          <small>{{ card.label }}</small>
          <OrbitSkeleton
            v-if="
              card.value === null &&
              (card.key === 'accounts' ? accounts.isLoading.value : common.loading)
            "
            :rows="1"
          />
          <strong v-else>{{ card.value ?? t('explorerPage.em') }}</strong>
          <small v-if="card.hint">{{ card.hint }}</small>
        </div>
      </div>
    </SC_Card>
    <StatsChart
      :title="t('explorerPage.statsTitle')"
      :subtitle="activitySubtitle"
      :info="t('explorerStats.activityInfo')"
      :points="activity.points.value"
      :series="activity.series.value"
      kind="stack"
      v-bind="common"
      :digits="perDay ? 1 : 0"
      :height="detailed ? 340 : 260"
    />

    <SC_Columns>
      <StatsChart
        :title="t('explorerStats.publicationsTitle')"
        :subtitle="perDayHint"
        :info="t('explorerStats.publicationsInfo')"
        :points="publications.points.value"
        :series="publications.series.value"
        kind="line"
        v-bind="common"
        :digits="perDay ? 1 : 0"
      />

      <StatsChart
        :title="t('explorerStats.engagementTitle')"
        :subtitle="t('explorerStats.engagementSubtitle')"
        :info="t('explorerStats.engagementInfo')"
        :points="engagement.points.value"
        :series="engagement.series.value"
        kind="line"
        v-bind="common"
        unit-hint=""
        :digits="2"
      />

      <StatsChart
        :title="t('explorerStats.transfersTitle')"
        :subtitle="transfersSubtitle"
        :info="t('explorerStats.transfersInfo')"
        :points="transfers.points.value"
        :series="transfers.series.value"
        kind="bar"
        v-bind="common"
        :digits="perDay ? 1 : 0"
      />

      <StatsChart
        :title="t('explorerStats.accountsTitle')"
        :subtitle="accountsSubtitle"
        :info="t('explorerStats.accountsInfo')"
        :points="accountsPoints"
        :series="accountsSeries"
        kind="bar"
        granularity="day"
        :loading="accounts.isLoading.value"
        :error="accounts.error.value"
        @retry="common.onRetry"
      />
    </SC_Columns>
    <ActivityHeatmap />
    <SC_Columns>
      <StatsChart
        :title="t('explorerStats.emissionTitle')"
        :subtitle="emissionSubtitle"
        :info="t('explorerStats.emissionInfo')"
        :points="emissionPoints"
        :series="emissionSeries"
        kind="line"
        granularity="day"
        :zero-based="false"
        :loading="chainSamples.loading.value"
      />

      <StatsChart
        :title="t('explorerStats.difficultyTitle')"
        :subtitle="t('explorerStats.difficultySubtitle')"
        :info="t('explorerStats.difficultyInfo')"
        :points="difficultyPoints"
        :series="difficultySeries"
        kind="line"
        granularity="day"
        :zero-based="false"
        :loading="chainSamples.loading.value"
      />
    </SC_Columns>
  </ExplorerFrame>
</template>

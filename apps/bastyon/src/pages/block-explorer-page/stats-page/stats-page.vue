<template>
  <SC_ExplorerWork>
    <SC_ExplorerPage>
      <ExplorerHeader />

      <SC_StatsTop>
        <StatsPeriodBar />

        <SC_ExplorerStatsRow>
          <SC_StatCard v-for="card in cards" :key="card.key">
            <SC_StatCardLabel>{{ card.label }}</SC_StatCardLabel>
            <SC_StatCardValue>
              <Skeleton v-if="card.value === null" :width="90" :height="22" />
              <template v-else>{{ card.value }}</template>
            </SC_StatCardValue>
            <SC_StatCardHint>{{ card.hint }}</SC_StatCardHint>
          </SC_StatCard>
        </SC_ExplorerStatsRow>
      </SC_StatsTop>

      <SC_ChartsGrid>
        <StatsChart
          class="wide"
          :title="t('explorerPage.statsTitle')"
          :subtitle="activitySubtitle"
          :info="t('explorerStats.activityInfo')"
          :points="activity.points.value"
          :series="activity.series.value"
          kind="stack"
          v-bind="common"
          :digits="perDay ? 1 : 0"
          :height="300"
        />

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
        />

        <ActivityHeatmap />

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
      </SC_ChartsGrid>
    </SC_ExplorerPage>
  </SC_ExplorerWork>
</template>

<script setup lang="ts">
import { Skeleton } from '@/components'
import ExplorerHeader from '../components/explorer-header/explorer-header.vue'
import StatsChart from '../components/stats-chart/stats-chart.vue'
import StatsPeriodBar from '../components/stats-period-bar/stats-period-bar.vue'
import ActivityHeatmap from '../components/activity-heatmap/activity-heatmap.vue'
import {
  SC_ExplorerWork,
  SC_ExplorerPage,
  SC_ExplorerStatsRow,
  SC_StatCard,
  SC_StatCardLabel,
  SC_StatCardValue,
  SC_StatCardHint,
} from '../block-explorer-page.styled'
import { SC_StatsTop, SC_ChartsGrid } from './stats-page.styled'
import { useStatistics } from '@/features/explorer/stats/use-statistics'
// Вкладка «Статистика»: один период на всю страницу и графики, которые по
// нему строятся. «Новые аккаунты» и «Когда сеть активна» — всегда за
// последнюю неделю: по суткам нода аккаунты не считает, по часам отдаёт
// только 7 дней.

defineOptions({ name: 'ExplorerStatsPage' })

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

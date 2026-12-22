<template>
  <SC_ChartCard>
    <SC_ChartHead>
      <SC_ChartTitleGroup>
        <SC_ChartTitle>
          {{ t('explorerStats.heatmapTitle') }}
          <InfoTooltip :text="t('explorerStats.heatmapInfo')" />
        </SC_ChartTitle>
        <SC_ChartSubtitle>{{ t('explorerStats.heatmapSubtitle') }}</SC_ChartSubtitle>
      </SC_ChartTitleGroup>
    </SC_ChartHead>

    <SC_Placeholder v-if="isLoading && !points.length">{{
      t('explorerPage.loading')
    }}</SC_Placeholder>
    <SC_Placeholder v-else-if="!points.length">{{ t('explorerStats.error') }}</SC_Placeholder>
    <template v-else>
      <SC_Heatmap role="table" :aria-label="t('explorerStats.heatmapTitle')">
        <span />
        <SC_HourLabel v-for="h in 24" :key="`h${h}`" aria-hidden="true">
          {{ (h - 1) % 6 === 0 ? h - 1 : '' }}
        </SC_HourLabel>
        <template v-for="day in 7" :key="`d${day}`">
          <SC_DayLabel role="rowheader">{{ weekdayName(day - 1) }}</SC_DayLabel>
          <SC_Cell
            v-for="cell in cells.slice((day - 1) * 24, day * 24)"
            :key="cell.hour"
            role="cell"
            :class="`l${heatLevel(cell.value, range.min, range.max)}`"
            :title="cellLabel(cell)"
            :aria-label="cellLabel(cell)"
          />
        </template>
      </SC_Heatmap>
      <SC_HeatNote v-if="peak">
        {{
          t('explorerStats.heatmapPeak', {
            when: cellWhen(peak),
            n: formatValue(peak.value, locale),
          })
        }}
      </SC_HeatNote>
    </template>
  </SC_ChartCard>
</template>

<script setup lang="ts">
import InfoTooltip from '../shared/info-tooltip.vue'
import { heatLevel } from '@/features/explorer/stats/heatmap'
import { formatValue } from '@/features/explorer/stats/chart-format'
import {
  SC_ChartCard,
  SC_ChartHead,
  SC_ChartTitleGroup,
  SC_ChartTitle,
  SC_ChartSubtitle,
  SC_Placeholder,
} from '../stats-chart/stats-chart.styled'
import {
  SC_Heatmap,
  SC_DayLabel,
  SC_HourLabel,
  SC_Cell,
  SC_HeatNote,
} from './activity-heatmap.styled'
import { useHeatmap } from '@/features/explorer/stats/use-heatmap'
// Часы активности за последнюю неделю: строки — дни недели, столбцы — часы
// суток по местному времени, насыщенность — сколько транзакций было в этот час.

defineOptions({ name: 'ActivityHeatmap' })

const { t, locale, points, isLoading, cells, range, peak, weekdayName, cellWhen, cellLabel } =
  useHeatmap()
</script>

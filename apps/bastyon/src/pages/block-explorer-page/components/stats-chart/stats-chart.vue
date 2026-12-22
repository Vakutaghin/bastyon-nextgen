<template>
  <SC_ChartCard :aria-busy="loading">
    <SC_ChartHead>
      <SC_ChartTitleGroup>
        <SC_ChartTitle>
          {{ title }}
          <InfoTooltip v-if="info" :text="info" />
        </SC_ChartTitle>
        <SC_ChartSubtitle v-if="subtitle">{{ subtitle }}</SC_ChartSubtitle>
      </SC_ChartTitleGroup>
      <SC_ChartTools>
        <slot name="tools" />
        <SC_ToolButton
          v-if="points.length"
          type="button"
          :aria-pressed="showTable"
          @click="showTable = !showTable"
        >
          {{ showTable ? t('explorerStats.showChart') : t('explorerStats.showTable') }}
        </SC_ToolButton>
      </SC_ChartTools>
    </SC_ChartHead>

    <SC_ChartBody :class="{ refreshing: loading && points.length > 0 }">
      <SC_Placeholder v-if="!points.length && loading">{{
        t('explorerPage.loading')
      }}</SC_Placeholder>
      <SC_Placeholder v-else-if="!points.length && error">
        {{ t('explorerStats.error') }}
        <SC_NoteButton type="button" @click="emit('retry')">{{
          t('explorerStats.retry')
        }}</SC_NoteButton>
      </SC_Placeholder>
      <SC_Placeholder v-else-if="!points.length">{{
        emptyText || t('explorerPage.statsEmpty')
      }}</SC_Placeholder>

      <SC_TableWrap v-else-if="showTable">
        <SC_Table>
          <thead>
            <tr>
              <th scope="col">{{ t('explorerStats.period') }}</th>
              <th v-for="s in visibleSeries" :key="s.key" scope="col">{{ s.label }}</th>
              <th v-if="kind === 'stack' && visibleSeries.length > 1" scope="col">
                {{ t('explorerStats.total') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in tableRows" :key="p.t">
              <td>{{ formatPeriod(p.t, p.end, granularity, locale) }}</td>
              <td v-for="s in visibleSeries" :key="s.key">
                {{ formatValue(p.values[s.key] ?? null, locale, digits) }}
              </td>
              <td v-if="kind === 'stack' && visibleSeries.length > 1">
                {{ formatValue(totalAt(p), locale, digits) }}
              </td>
            </tr>
          </tbody>
        </SC_Table>
      </SC_TableWrap>

      <SC_Plot v-else ref="hostRef" @pointermove="onPointerMove" @pointerleave="setHover(null)">
        <svg
          ref="svgRef"
          role="img"
          tabindex="0"
          :aria-label="ariaLabel"
          @keydown="onKeydown"
          @focus="onFocus"
          @blur="setHover(null)"
        />
        <SC_Tooltip v-show="hoverPoint" ref="tooltipRef" aria-hidden="true">
          <template v-if="hoverPoint">
            <SC_TooltipDate>
              {{ formatPeriod(hoverPoint.t, hoverPoint.end, granularity, locale) }}
              <template v-if="unitHint"> · {{ unitHint }}</template>
            </SC_TooltipDate>
            <SC_TooltipRow v-for="s in tooltipSeries" :key="s.key">
              <SC_TooltipKey :color="s.color" />
              <span>{{ s.label }}</span>
              <strong>{{ formatValue(hoverPoint.values[s.key] ?? null, locale, digits) }}</strong>
            </SC_TooltipRow>
            <SC_TooltipRow v-if="kind === 'stack' && visibleSeries.length > 1" class="total">
              <span />
              <span>{{ t('explorerStats.total') }}</span>
              <strong>{{ formatValue(totalAt(hoverPoint), locale, digits) }}</strong>
            </SC_TooltipRow>
          </template>
        </SC_Tooltip>
      </SC_Plot>
    </SC_ChartBody>

    <SC_Legend
      v-if="series.length > 1 && points.length"
      :aria-label="t('explorerStats.legendLabel')"
    >
      <SC_LegendItem
        v-for="s in series"
        :key="s.key"
        type="button"
        :class="{ off: hidden.has(s.key) }"
        :aria-pressed="!hidden.has(s.key)"
        :title="t('explorerStats.legendHint')"
        @click="toggle(s.key)"
        @dblclick.prevent="solo(s.key)"
      >
        <SC_LegendKey :color="s.color" :class="{ line: kind === 'line', off: hidden.has(s.key) }" />
        {{ s.label }}
      </SC_LegendItem>
    </SC_Legend>
  </SC_ChartCard>
</template>

<script setup lang="ts">
// Один график статистики эксплорера. Легенда — переключатели: нажатие прячет
// или возвращает серию, двойное — оставляет только её. Наведение (и стрелки
// с клавиатуры) показывает значения всех серий в точке. Таблица — те же числа
// без графика: у части цветов палитры контраст с фоном ниже 3:1.
import { useChart } from '@/features/explorer/stats/use-chart'
import { useI18n } from 'vue-i18n'
import InfoTooltip from '../shared/info-tooltip.vue'
import type { ChartPoint, Granularity } from '@/features/explorer/stats/stats-model'
import { formatPeriod, formatValue } from '@/features/explorer/stats/chart-format'
import type { ChartKind, ChartSeries } from '@/features/explorer/stats/render-chart'
import {
  SC_ChartCard,
  SC_ChartHead,
  SC_ChartTitleGroup,
  SC_ChartTitle,
  SC_ChartSubtitle,
  SC_ChartTools,
  SC_ToolButton,
  SC_NoteButton,
  SC_ChartBody,
  SC_Plot,
  SC_Tooltip,
  SC_TooltipDate,
  SC_TooltipRow,
  SC_TooltipKey,
  SC_Legend,
  SC_LegendItem,
  SC_LegendKey,
  SC_Placeholder,
  SC_TableWrap,
  SC_Table,
} from './stats-chart.styled'

defineOptions({ name: 'StatsChart' })

const props = withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    info?: string
    points: ChartPoint[]
    series: ChartSeries[]
    kind: ChartKind
    granularity: Granularity
    /** Знаков после запятой в подсказке и таблице. */
    digits?: number
    /** Что значат числа, если не «штук за период»: «в среднем за сутки». */
    unitHint?: string
    loading?: boolean
    error?: unknown
    emptyText?: string
    height?: number
    /** Ось значений от нуля (у линий можно без). */
    zeroBased?: boolean
  }>(),
  {
    subtitle: '',
    info: '',
    digits: 0,
    unitHint: '',
    loading: false,
    emptyText: '',
    height: 260,
    zeroBased: true,
  }
)

const emit = defineEmits<{ retry: [] }>()

const { t, locale } = useI18n()

const {
  hidden,
  showTable,
  visibleSeries,
  hoverPoint,
  tooltipSeries,
  tableRows,
  ariaLabel,
  totalAt,
  toggle,
  solo,
  setHover,
  onPointerMove,
  onFocus,
  onKeydown,
} = useChart(props)
</script>

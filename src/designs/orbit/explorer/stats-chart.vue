<script setup lang="ts">
import type { ChartPoint, Granularity } from '@/features/explorer/stats/stats-model'
import type { ChartKind, ChartSeries } from '@/features/explorer/stats/render-chart'
import { useI18n } from 'vue-i18n'
import { ChartSpline } from '@lucide/vue'
import { useChart } from '@/features/explorer/stats/use-chart'
import { formatPeriod, formatValue } from '@/features/explorer/stats/chart-format'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Card } from './styled'
import { SC_Chart, SC_Key } from './chart.styled'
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
    overview?: boolean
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

    height: 260,
    zeroBased: true,
  }
)

defineEmits<{ retry: [] }>()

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
<template>
  <SC_Card :data-testid="overview ? 'chain-activity' : 'stats-chart'">
    <div class="between">
      <h2><ChartSpline :size="20" />{{ title }}</h2>
      <RouterLink v-if="overview" to="/explorer/stats">{{
        t('explorerStats.allStats')
      }}</RouterLink>
    </div>
    <small v-if="subtitle">{{ subtitle }}</small>
    <slot />
    <SC_Chart :aria-busy="loading">
      <OrbitSkeleton v-if="!points.length && loading" :rows="3" />
      <div v-else-if="!points.length && error" role="alert">
        {{ t('explorerStats.error') }}
        <OrbitButton variant="soft" @click="$emit('retry')">{{
          t('explorerStats.retry')
        }}</OrbitButton>
      </div>
      <small v-else-if="!points.length">{{ t('explorerPage.statsEmpty') }}</small>
      <template v-else>
        <div v-if="showTable" class="table" tabindex="0">
          <table>
            <thead>
              <tr>
                <th>{{ t('explorerStats.period') }}</th>
                <th v-for="s in visibleSeries" :key="s.key">{{ s.label }}</th>
                <th v-if="kind === 'stack' && visibleSeries.length > 1">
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
          </table>
        </div>
        <div
          v-else
          ref="hostRef"
          class="plot"
          @pointermove="onPointerMove"
          @pointerleave="setHover(null)"
        >
          <svg
            ref="svgRef"
            role="img"
            tabindex="0"
            :aria-label="ariaLabel"
            @keydown="onKeydown"
            @focus="onFocus"
            @blur="setHover(null)"
          />
          <div v-show="hoverPoint" ref="tooltipRef" class="values">
            <template v-if="hoverPoint">
              <b>{{ formatPeriod(hoverPoint.t, hoverPoint.end, granularity, locale) }}</b>
              <div v-for="s in tooltipSeries" :key="s.key">
                <SC_Key :color="s.color" />{{ s.label }}
                <b>{{ formatValue(hoverPoint.values[s.key] ?? null, locale, digits) }}</b>
              </div>
              <div v-if="kind === 'stack' && visibleSeries.length > 1">
                {{ t('explorerStats.total')
                }}<b>{{ formatValue(totalAt(hoverPoint), locale, digits) }}</b>
              </div>
            </template>
          </div>
        </div>
        <div class="line" role="group" :aria-label="t('explorerStats.legendLabel')">
          <button
            type="button"
            v-for="s in series"
            :key="s.key"
            :aria-pressed="!hidden.has(s.key)"
            :title="t('explorerStats.legendHint')"
            @click="toggle(s.key)"
            @dblclick.prevent="solo(s.key)"
          >
            <SC_Key :color="s.color" />{{ s.label }}
          </button>
        </div>
        <div class="between">
          <small v-if="unitHint">{{ unitHint }}</small>
          <OrbitButton :aria-pressed="showTable" variant="soft" @click="showTable = !showTable">{{
            t(showTable ? 'explorerStats.showChart' : 'explorerStats.showTable')
          }}</OrbitButton>
        </div>
      </template>
    </SC_Chart>
    <details v-if="info">
      <summary>{{ title }}</summary>
      <small>{{ info }}</small>
    </details>
  </SC_Card>
</template>

<template>
  <SC_Chart>
    <!-- Один ряд: столбики по дням (зрители, время) или линия (удержание).
         Наведение и стрелки показывают значение; таблица под графиком —
         то же самое без наведения. -->
    <SC_Plot
      ref="plotRef"
      tabindex="0"
      role="img"
      :aria-label="title"
      :class="{ hovering: active !== null }"
      @pointermove="onPointer"
      @pointerleave="active = null"
      @focus="onFocus"
      @blur="active = null"
      @keydown="onKey"
    >
      <svg :width="width" :height="HEIGHT" aria-hidden="true">
        <g class="grid">
          <line
            v-for="tick in ticks"
            :key="tick"
            :x1="LEFT"
            :x2="width - RIGHT"
            :y1="yOf(tick)"
            :y2="yOf(tick)"
          />
        </g>
        <g class="axis">
          <text
            v-for="tick in ticks"
            :key="tick"
            :x="LEFT - 8"
            :y="yOf(tick)"
            text-anchor="end"
            dominant-baseline="middle"
          >
            {{ formatTick(tick) }}
          </text>
          <text
            v-for="index in xLabels"
            :key="index"
            :x="xOf(index)"
            :y="HEIGHT - 6"
            :text-anchor="xAnchor(index)"
          >
            {{ points[index]!.label }}
          </text>
        </g>

        <g v-if="kind === 'columns'">
          <path
            v-for="(point, index) in points"
            :key="index"
            class="bar"
            :class="{ active: index === active }"
            :d="columnPath(xOf(index) - barWidth / 2, barWidth, yOf(point.value), baseline)"
          />
        </g>
        <g v-else-if="points.length">
          <path class="area" :d="areaPath" />
          <path class="line" :d="linePath" />
        </g>

        <g v-if="active !== null && kind === 'line'" class="crosshair">
          <line :x1="xOf(active)" :x2="xOf(active)" :y1="TOP" :y2="baseline" />
          <circle :cx="xOf(active)" :cy="yOf(points[active]!.value)" r="4" />
        </g>
      </svg>

      <SC_Tooltip v-if="active !== null" ref="tipRef" :at-x="tooltipAt.x" :at-y="tooltipAt.y">
        <strong>{{ formatValue(points[active]!.value) }}</strong>
        <span>{{ points[active]!.label }}</span>
      </SC_Tooltip>
    </SC_Plot>

    <SC_TableToggle>
      <summary>{{ t('mediaStudio.stats.showTable') }}</summary>
      <table>
        <caption class="visually-hidden">
          {{
            title
          }}
        </caption>
        <thead>
          <tr>
            <th scope="col">{{ columnLabel }}</th>
            <th scope="col">{{ valueLabel }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(point, index) in tableRows" :key="index">
            <td>{{ point.label }}</td>
            <td>{{ formatValue(point.value) }}</td>
          </tr>
        </tbody>
      </table>
    </SC_TableToggle>
  </SC_Chart>
</template>

<script setup lang="ts">
import { SC_Chart, SC_Plot, SC_TableToggle, SC_Tooltip } from './stats-chart.styled'

import { useStatsChart, type ChartProps } from '@/features/media/studio/use-stats-chart'
const props = defineProps<ChartProps>()
const {
  t,
  active,
  onPointer,
  onFocus,
  onKey,
  width,
  HEIGHT,
  LEFT,
  RIGHT,
  TOP,
  ticks,
  yOf,
  xOf,
  xLabels,
  xAnchor,
  columnPath,
  barWidth,
  baseline,
  areaPath,
  linePath,
  tooltipAt,
  tableRows,
} = useStatsChart(props)
</script>

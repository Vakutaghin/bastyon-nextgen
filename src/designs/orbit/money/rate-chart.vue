<script setup lang="ts">
import { watch, useId } from 'vue'
import { ChartNoAxesCombined } from '@lucide/vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Panel, SC_Chart } from './wallet.styled'
import { useRateChart } from './use-rate-chart'
const emit = defineEmits<{ price: [value: number | null] }>()
const gradient = useId()
const {
  t,
  loading,
  error,
  retry,
  currentPrice,
  PERIOD_OPTIONS,
  periodDays,
  setPeriod,
  stats,
  chartDaysLabel,
  points,
  path,
  dates,
  selected,
  quote,
  index,
  locate,
  move,
  percent,
} = useRateChart()
watch(currentPrice, (p) => emit('price', p), { immediate: true })
</script>
<template>
  <SC_Panel data-testid="pkoin-rate" :aria-busy="loading">
    <div class="heading">
      <h2><ChartNoAxesCombined :size="20" />{{ t('wallet.pkoinRateTitle') }}</h2>
      <strong v-if="currentPrice" class="price" :title="t('wallet.currentRate')"
        >${{ currentPrice.toFixed(4) }}</strong
      >
    </div>
    <div class="periods" role="group" :aria-label="t('wallet.periodLabel')">
      <button
        v-for="p in PERIOD_OPTIONS"
        :key="p.value"
        type="button"
        :aria-pressed="p.value === periodDays"
        @click="setPeriod(p.value)"
      >
        {{ p.label }}
      </button>
    </div>
    <OrbitSkeleton v-if="loading && !currentPrice" :rows="3" />
    <div v-else-if="error" class="row" role="status">
      {{ error
      }}<OrbitButton variant="soft" @click="retry">{{ t('messenger.history.retry') }}</OrbitButton>
    </div>
    <template v-else-if="selected && stats">
      <SC_Chart
        tabindex="0"
        role="slider"
        :aria-label="t('wallet.pkoinRateTitle')"
        :aria-valuenow="index ?? points.length - 1"
        :aria-valuetext="quote"
        :aria-valuemax="points.length - 1"
        aria-valuemin="0"
        @pointerdown="locate"
        @pointermove="locate"
        @pointerleave="$event.pointerType === 'mouse' && (index = undefined)"
        @blur="index = undefined"
        @keydown.left.prevent="move(-1)"
        @keydown.down.prevent="move(-1)"
        @keydown.up.prevent="move(1)"
        @keydown.right.prevent="move(1)"
        @keydown.home.prevent="index = 0"
        @keydown.end.prevent="index = undefined"
      >
        <svg viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient :id="gradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="currentColor" stop-opacity=".23" />
              <stop offset="100%" stop-color="currentColor" stop-opacity="0" />
            </linearGradient>
          </defs>
          <path :d="path + ' L600 160 H0 Z'" :fill="'url(#' + gradient + ')'" />
          <path
            :d="path"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            vector-effect="non-scaling-stroke"
          />
          <line
            :x1="selected.x"
            :x2="selected.x"
            y1="0"
            y2="160"
            stroke="currentColor"
            stroke-dasharray="4 4"
          />
          <circle
            :cx="selected.x"
            :cy="selected.y"
            r="5"
            fill="currentColor"
            stroke="var(--ui-bg-panel)"
            stroke-width="2"
          />
        </svg>
        <div class="dates" v-if="dates.length" aria-hidden="true">
          <small v-for="(label, i) in dates" :key="i">{{ label }}</small>
        </div>
        <output>{{ quote }}</output>
      </SC_Chart>
      <div class="split stats">
        <div v-if="stats.period != null">
          <small>{{ t('wallet.statFor', { period: chartDaysLabel }) }}</small
          ><b :class="{ loss: stats.period < 0 }">{{ percent(stats.period) }}</b>
        </div>
        <div v-if="stats.day != null">
          <small>{{ t('wallet.statFor24h') }}</small
          ><b :class="{ loss: stats.day < 0 }">{{ percent(stats.day) }}</b>
        </div>
        <div>
          <small>{{ t('wallet.statMaxFor', { period: chartDaysLabel }) }}</small
          ><b>${{ stats.high.toFixed(4) }}</b>
        </div>
        <div>
          <small>{{ t('wallet.statMinFor', { period: chartDaysLabel }) }}</small
          ><b>${{ stats.low.toFixed(4) }}</b>
        </div>
      </div>
    </template>
  </SC_Panel>
</template>

<script setup lang="ts">
import { PERIOD_PRESETS } from '@/features/explorer/stats/stats-period'
import { usePeriodBar } from '@/features/explorer/stats/use-period-bar'
import { SC_Period } from './chart.styled'
const { t, period, customOpen, sync, syncedLabel, GENESIS_SEC, fromSec, toSec, nowSec, pick } =
  usePeriodBar()
function selectPreset(preset: (typeof PERIOD_PRESETS)[number]) {
  period.selectPreset(preset)
  customOpen.value = false
}
function date(seconds: number) {
  const d = new Date(seconds * 1000)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
function change(edge: 'from' | 'to', event: Event) {
  const el = event.target as HTMLInputElement
  if (el.value && el.validity.valid) pick(edge, new Date(el.value + 'T00:00:00').getTime() / 1000)
  else el.value = date(edge === 'from' ? fromSec.value : toSec.value)
}
</script>
<template>
  <SC_Period>
    <div class="line presets" role="group" :aria-label="t('explorerStats.periodLabel')">
      <button
        v-for="p in PERIOD_PRESETS"
        :key="p"
        :aria-pressed="period.preset.value === p"
        @click="selectPreset(p)"
      >
        {{ t('explorerStats.presets.' + p) }}
      </button>
      <button
        :aria-pressed="period.preset.value === 'custom'"
        :aria-expanded="customOpen"
        @click="customOpen = !customOpen"
      >
        {{ t('explorerStats.presets.custom') }}
      </button>
    </div>
    <div v-if="customOpen" class="line">
      <label
        >{{ t('explorerStats.from') }}
        <input
          type="date"
          :min="date(GENESIS_SEC)"
          :max="date(toSec)"
          :value="date(fromSec)"
          @change="change('from', $event)"
      /></label>
      <label
        >{{ t('explorerStats.to') }}
        <input
          type="date"
          :min="date(fromSec)"
          :max="date(nowSec)"
          :value="date(toSec)"
          @change="change('to', $event)"
      /></label>
    </div>
    <div
      class="line"
      role="group"
      v-if="period.granularities.value.length > 1"
      :aria-label="t('explorerStats.stepLabel')"
    >
      <button
        v-for="g in period.granularities.value"
        :key="g"
        :aria-pressed="period.granularity.value === g"
        @click="period.selectGranularity(g)"
      >
        {{ t('explorerStats.steps.' + g) }}
      </button>
    </div>
    <small role="status" :title="t('explorerStats.syncHint')">
      <template v-if="sync.progress.value">{{
        t('explorerStats.progress', sync.progress.value)
      }}</template>
      <template v-else-if="sync.failed.value"
        >{{ t('explorerStats.partsFailed', { n: sync.failed.value }) }}
        <button @click="sync.refresh">{{ t('explorerStats.retry') }}</button></template
      >
      <template v-else-if="sync.syncedAt.value"
        >{{ t('explorerStats.syncedAt', { date: syncedLabel }) }}
        <button @click="sync.refresh">{{ t('explorerStats.refresh') }}</button></template
      >
    </small>
  </SC_Period>
</template>

<template>
  <SC_PeriodBar>
    <SC_Segmented role="group" :aria-label="t('explorerStats.periodLabel')">
      <SC_SegmentButton
        v-for="p in PERIOD_PRESETS"
        :key="p"
        type="button"
        :class="{ active: period.preset.value === p }"
        :aria-pressed="period.preset.value === p"
        @click="period.selectPreset(p)"
      >
        {{ t(`explorerStats.presets.${p}`) }}
      </SC_SegmentButton>
      <SC_SegmentButton
        type="button"
        :class="{ active: period.preset.value === 'custom' || customOpen }"
        :aria-pressed="period.preset.value === 'custom'"
        :aria-expanded="customOpen"
        @click="customOpen = !customOpen"
      >
        {{ t('explorerStats.presets.custom') }}
      </SC_SegmentButton>
    </SC_Segmented>

    <SC_Segmented
      v-if="period.granularities.value.length > 1"
      role="group"
      :aria-label="t('explorerStats.stepLabel')"
    >
      <SC_SegmentButton
        v-for="g in period.granularities.value"
        :key="g"
        type="button"
        :class="{ active: period.granularity.value === g }"
        :aria-pressed="period.granularity.value === g"
        @click="period.selectGranularity(g)"
      >
        {{ t(`explorerStats.steps.${g}`) }}
      </SC_SegmentButton>
    </SC_Segmented>

    <SC_CustomRange v-if="customOpen">
      <span aria-hidden="true">{{ t('explorerStats.from') }}</span>
      <DateTimePicker
        :value="fromSec"
        :show-time="false"
        :allow-clear="false"
        :show-today="false"
        :min="GENESIS_SEC"
        :max="toSec"
        size="middle"
        :aria-label="t('explorerStats.from')"
        @change="(v: number) => pick('from', v)"
      />
      <span aria-hidden="true">{{ t('explorerStats.to') }}</span>
      <DateTimePicker
        :value="toSec"
        :show-time="false"
        :allow-clear="false"
        :min="fromSec"
        :max="nowSec"
        size="middle"
        :aria-label="t('explorerStats.to')"
        @change="(v: number) => pick('to', v)"
      />
    </SC_CustomRange>

    <!-- Своя строка постоянной высоты: «Загружено x из y», дата и ошибки
         сменяют друг друга, не сдвигая графики и таблицы под панелью. -->
    <SC_SyncStatus role="status" aria-live="polite" :title="t('explorerStats.syncHint')">
      <template v-if="sync.progress.value">
        {{
          t('explorerStats.progress', {
            done: sync.progress.value.done,
            total: sync.progress.value.total,
          })
        }}
      </template>
      <template v-else-if="sync.failed.value">
        <span>{{ t('explorerStats.partsFailed', { n: sync.failed.value }) }}</span>
        <SC_SyncButton type="button" @click="sync.refresh">
          {{ t('explorerStats.retry') }}
        </SC_SyncButton>
      </template>
      <template v-else-if="sync.syncedAt.value">
        <span>{{ t('explorerStats.syncedAt', { date: syncedLabel }) }}</span>
        <SC_SyncButton type="button" @click="sync.refresh">
          {{ t('explorerStats.refresh') }}
        </SC_SyncButton>
      </template>
    </SC_SyncStatus>
  </SC_PeriodBar>
</template>

<script setup lang="ts">
// Период статистики: готовые отрезки, свой диапазон двумя календарями (один
// двойной на телефоне не помещается) и шаг графика — только осмысленные для
// периода. Выбор общий для «Обзора» и «Статистики» (use-stats-period). Под
// ним — состояние истории на устройстве (stats-sync) с «Обновить».
import DateTimePicker from '@/components/date-time-picker'
import { PERIOD_PRESETS } from '@/features/explorer/stats/stats-period'
import { usePeriodBar } from '@/features/explorer/stats/use-period-bar'
import {
  SC_PeriodBar,
  SC_Segmented,
  SC_SegmentButton,
  SC_CustomRange,
  SC_SyncStatus,
  SC_SyncButton,
} from './stats-period-bar.styled'

defineOptions({ name: 'StatsPeriodBar' })

const { t, period, customOpen, sync, syncedLabel, GENESIS_SEC, fromSec, toSec, nowSec, pick } =
  usePeriodBar()
</script>

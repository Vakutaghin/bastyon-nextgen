<script setup lang="ts">
import { ref } from 'vue'
import { Grid3x3 } from '@lucide/vue'
import { useHeatmap } from '@/features/explorer/stats/use-heatmap'
import { heatLevel } from '@/features/explorer/stats/heatmap'
import { formatValue } from '@/features/explorer/stats/chart-format'
import { useStatsSync } from '@/features/explorer/stats/stats-sync'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Card } from './styled'
import { SC_Heat } from './chart.styled'
const { t, locale, points, isLoading, cells, range, peak, weekdayName, cellWhen, cellLabel } =
  useHeatmap()
const selected = ref<number>()
const sync = useStatsSync()
function move(event: KeyboardEvent, index: number) {
  const offsets: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowDown: 24,
    ArrowUp: -24,
  }
  const offset = offsets[event.key]
  if (!offset) return
  event.preventDefault()
  const next = index + offset
  if (next < 0 || next >= cells.value.length) return
  const group = (event.currentTarget as HTMLElement).closest('[role="group"]')
  group?.querySelectorAll('button')[next]?.focus()
}
</script>
<template>
  <SC_Card data-testid="chain-heatmap">
    <h2><Grid3x3 :size="20" />{{ t('explorerStats.heatmapTitle') }}</h2>
    <small>{{ t('explorerStats.heatmapSubtitle') }}</small>
    <OrbitSkeleton v-if="isLoading && !points.length" :rows="3" />
    <div class="line" v-else-if="!points.length">
      {{ t('explorerStats.error') }}
      <OrbitButton variant="soft" @click="sync.refresh">{{ t('explorerStats.retry') }}</OrbitButton>
    </div>
    <template v-else>
      <SC_Heat role="group" :aria-label="t('explorerStats.heatmapTitle')">
        <div class="hours">
          <span /><span v-for="h in 24" :key="h">{{ (h - 1) % 6 === 0 ? h - 1 : '' }}</span>
        </div>
        <div class="hours" v-for="d in 7" :key="d">
          <span>{{ weekdayName(d - 1) }}</span>
          <button
            type="button"
            v-for="cell in cells.slice((d - 1) * 24, d * 24)"
            :key="cell.hour"
            :tabindex="(selected ?? 0) === cell.weekday * 24 + cell.hour ? 0 : -1"
            @keydown="move($event, cell.weekday * 24 + cell.hour)"
            :class="'l' + heatLevel(cell.value, range.min, range.max)"
            :title="cellLabel(cell)"
            :aria-label="cellLabel(cell)"
            @focus="selected = (d - 1) * 24 + cell.hour"
            @click="selected = (d - 1) * 24 + cell.hour"
          />
        </div>
      </SC_Heat>
      <b v-if="selected !== undefined && cells[selected]" role="status">{{
        cellLabel(cells[selected]!)
      }}</b>
      <small v-if="peak">{{
        t('explorerStats.heatmapPeak', { when: cellWhen(peak), n: formatValue(peak.value, locale) })
      }}</small>
    </template>
    <details>
      <summary>{{ t('explorerStats.heatmapTitle') }}</summary>
      <small>{{ t('explorerStats.heatmapInfo') }}</small>
    </details>
  </SC_Card>
</template>

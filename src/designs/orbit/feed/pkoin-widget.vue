<script setup lang="ts">
import { ref } from 'vue'
import { Maximize2, RefreshCw } from '@lucide/vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import { SC_Panel } from '../layout/panels.styled'
import RateChart from '../money/rate-chart.vue'
import RateLine from '../money/rate-line.vue'
import { useRateChart } from '../money/use-rate-chart'
import { SC_Quote } from './pkoin-widget.styled'

const expanded = ref(false)
const { t, currentPrice, loading, stats, dates, quote, path, percent, retry } = useRateChart({
  initialDays: 1,
  refreshMs: 5 * 60 * 1000,
})
</script>

<template>
  <SC_Panel data-testid="pkoin-widget" :aria-busy="loading">
    <SC_Quote
      v-if="currentPrice != null"
      :title="quote"
      type="button"
      aria-haspopup="dialog"
      @click="expanded = true"
    >
      <span class="heading">
        {{ t('wallet.pkoinRateTitle') }}<Maximize2 :size="16" aria-hidden="true" />
      </span>
      <span class="quote" :class="{ gain: (stats?.day ?? 0) > 0, loss: (stats?.day ?? 0) < 0 }">
        <span>
          <strong>${{ currentPrice.toFixed(4) }}</strong>
          <small v-if="stats?.day != null">
            <b>{{ percent(stats.day) }}</b> <span>{{ t('wallet.statFor24h') }}</span>
          </small>
        </span>
        <RateLine v-if="dates.length" :path="path" />
      </span>
    </SC_Quote>
    <OrbitSkeleton v-else-if="loading" :rows="1" />
    <template v-else>
      <header>
        <h2>{{ t('wallet.pkoinRateTitle') }}</h2>
        <OrbitButton variant="ghost" :icon-label="t('messenger.history.retry')" @click="retry">
          <RefreshCw :size="17" />
        </OrbitButton>
      </header>
      <small role="status">{{ t('wallet.errorNoRateData') }}</small>
    </template>
    <OrbitDialog v-model:open="expanded" :title="t('wallet.pkoinRateTitle')">
      <RateChart embedded />
    </OrbitDialog>
  </SC_Panel>
</template>

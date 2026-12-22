<script setup lang="ts">
import { Users, ChevronDown, ChevronUp } from '@lucide/vue'
import { useSubscriberStats } from '@/features/money/subscriptions/use-my-subscribers-tab'
import { formatPkoin } from '@/helpers/paid-subscription/format'
import OrbitButton from '../../controls/orbit-button.vue'
import OrbitSkeleton from '../../loader/orbit-skeleton.vue'
import { SC_Panel } from '../wallet.styled'
import CounterpartyRow from './counterparty-row.vue'
const {
  t,
  loading,
  failed,
  payments,
  reload,
  active,
  ended,
  showEnded,
  rows,
  warningFor,
  incomeMonth,
  incomeYear,
  priceKnown,
} = useSubscriberStats()
</script>
<template>
  <SC_Panel data-testid="subscribers">
    <h2><Users :size="19" />{{ t('paidSubscriptions.subscribers.title') }}</h2>
    <OrbitSkeleton v-if="loading" :rows="3" />
    <div v-else-if="failed" class="row" role="alert">
      {{ t('paidSubscriptions.subscribers.error')
      }}<OrbitButton variant="soft" @click="reload">{{ t('paidSubscriptions.retry') }}</OrbitButton>
    </div>
    <template v-else-if="payments">
      <div class="split stats">
        <div class="item">
          <small>{{ t('paidSubscriptions.subscribers.month') }}</small
          ><strong>{{ formatPkoin(incomeMonth) }} PKOIN</strong>
        </div>
        <div class="item">
          <small>{{ t('paidSubscriptions.subscribers.year') }}</small
          ><strong>{{ formatPkoin(incomeYear) }} PKOIN</strong>
        </div>
      </div>
      <small v-if="!rows.length">{{ t('paidSubscriptions.subscribers.empty') }}</small>
      <template v-else-if="priceKnown">
        <div class="heading">
          <b>{{ t('paidSubscriptions.subscribers.active') }}</b
          ><strong>{{ active.length }}</strong>
        </div>
        <CounterpartyRow
          v-for="row in active"
          :key="row.address"
          :row="row"
          :warning="warningFor(row.address)"
        />
        <OrbitButton
          v-if="ended.length"
          variant="soft"
          :aria-expanded="showEnded"
          @click="showEnded = !showEnded"
          >{{ t('paidSubscriptions.subscribers.ended', { count: ended.length })
          }}<component :is="showEnded ? ChevronUp : ChevronDown" :size="17"
        /></OrbitButton>
        <template v-if="showEnded"
          ><CounterpartyRow v-for="row in ended" :key="row.address" :row="row"
        /></template>
      </template>
    </template>
  </SC_Panel>
</template>

<template>
  <PriceEditor />

  <SC_PaidSection>
    <SC_PaidSectionTitle>{{ t('paidSubscriptions.subscribers.title') }}</SC_PaidSectionTitle>

    <SC_Empty v-if="loading && !payments">{{ t('paidSubscriptions.loading') }}</SC_Empty>
    <SC_Empty v-else-if="failed && !payments">
      {{ t('paidSubscriptions.subscribers.error') }}
      <div>
        <SC_Collapse type="button" @click="reload">{{ t('paidSubscriptions.retry') }}</SC_Collapse>
      </div>
    </SC_Empty>

    <template v-else-if="payments">
      <SC_Stats>
        <SC_Stat v-if="priceKnown">
          <SC_StatLabel>{{ t('paidSubscriptions.subscribers.active') }}</SC_StatLabel>
          <SC_StatValue>{{ active.length }}</SC_StatValue>
        </SC_Stat>
        <SC_Stat>
          <SC_StatLabel>{{ t('paidSubscriptions.subscribers.month') }}</SC_StatLabel>
          <SC_StatValue>{{ formatPkoin(incomeMonth) }} PKOIN</SC_StatValue>
        </SC_Stat>
        <SC_Stat>
          <SC_StatLabel>{{ t('paidSubscriptions.subscribers.year') }}</SC_StatLabel>
          <SC_StatValue>{{ formatPkoin(incomeYear) }} PKOIN</SC_StatValue>
        </SC_Stat>
      </SC_Stats>

      <SC_Empty v-if="!rows.length">{{ t('paidSubscriptions.subscribers.empty') }}</SC_Empty>

      <SC_List v-if="active.length">
        <CounterpartyRow
          v-for="row in active"
          :key="row.address"
          :row="row"
          :warning="warningFor(row.address)"
        />
      </SC_List>

      <template v-if="priceKnown && ended.length">
        <SC_Collapse type="button" :aria-expanded="showEnded" @click="showEnded = !showEnded">
          {{ t('paidSubscriptions.subscribers.ended', { count: ended.length }) }}
          {{ showEnded ? '▴' : '▾' }}
        </SC_Collapse>
        <SC_List v-if="showEnded">
          <CounterpartyRow v-for="row in ended" :key="row.address" :row="row" />
        </SC_List>
      </template>
    </template>
  </SC_PaidSection>
</template>

<script setup lang="ts">
import { formatPkoin } from '@/helpers/paid-subscription/format'
import CounterpartyRow from './counterparty-row.vue'
import PriceEditor from './price-editor.vue'
import {
  SC_PaidSection,
  SC_PaidSectionTitle,
  SC_Stats,
  SC_Stat,
  SC_StatLabel,
  SC_StatValue,
  SC_List,
  SC_Empty,
  SC_Collapse,
} from './paid-subscriptions-page.styled'

import { useSubscriberStats } from '@/features/money/subscriptions/use-my-subscribers-tab'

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

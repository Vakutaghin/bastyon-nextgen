<template>
  <SC_PaidSection>
    <SC_PaidLead>{{ t('paidSubscriptions.mine.lead') }}</SC_PaidLead>

    <SC_Empty v-if="!ready && !failed">{{ t('paidSubscriptions.loading') }}</SC_Empty>
    <SC_Empty v-else-if="failed">
      {{
        t(store.myPaymentsError ? 'paidSubscriptions.mine.error' : 'paidSubscriptions.modal.error')
      }}
      <div>
        <SC_Collapse type="button" @click="load(true)">{{
          t('paidSubscriptions.retry')
        }}</SC_Collapse>
      </div>
    </SC_Empty>
    <SC_Empty v-else-if="!rows.length">{{ t('paidSubscriptions.mine.empty') }}</SC_Empty>

    <SC_List v-else>
      <CounterpartyRow v-for="row in rows" :key="row.address" :row="row" :warning="warningFor(row)">
        <SC_RowAction v-if="actionFor(row)" type="button" @click="store.openModal(row.address)">
          {{ actionFor(row) }}
        </SC_RowAction>
      </CounterpartyRow>
    </SC_List>
  </SC_PaidSection>
</template>

<script setup lang="ts">
import CounterpartyRow from './counterparty-row.vue'
import {
  SC_PaidSection,
  SC_PaidLead,
  SC_List,
  SC_Empty,
  SC_Collapse,
  SC_RowAction,
} from './paid-subscriptions-page.styled'

import { useMySubscriptions } from '@/features/money/subscriptions/use-my-subscriptions-tab'

const { t, store, failed, ready, load, rows, actionFor, warningFor } = useMySubscriptions()
</script>

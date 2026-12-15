<script setup lang="ts">
import { useMySubscriptions } from '@/features/money/subscriptions/use-my-subscriptions-tab'
import OrbitSkeleton from '../../loader/orbit-skeleton.vue'
import OrbitButton from '../../controls/orbit-button.vue'
import { SC_Panel } from '../wallet.styled'
import CounterpartyRow from './counterparty-row.vue'
const { t, ready, failed, rows, warningFor, actionFor, store, load } = useMySubscriptions()
</script>
<template>
  <SC_Panel data-testid="my-subscriptions">
    <p>{{ t('paidSubscriptions.mine.lead') }}</p>
    <div class="row" role="alert" v-if="failed">
      {{
        t(store.myPaymentsError ? 'paidSubscriptions.mine.error' : 'paidSubscriptions.modal.error')
      }}
      <OrbitButton variant="soft" @click="load(true)">{{
        t('paidSubscriptions.retry')
      }}</OrbitButton>
    </div>
    <OrbitSkeleton v-else-if="!ready" :rows="3" />
    <small v-else-if="!rows.length">{{ t('paidSubscriptions.mine.empty') }}</small>
    <CounterpartyRow
      v-for="row in rows"
      :key="row.address"
      :row="row"
      :warning="warningFor(row)"
      :unknown="store.priceFailed(row.address)"
    >
      <OrbitButton variant="soft" v-if="actionFor(row)" @click="store.openModal(row.address)">{{
        actionFor(row)
      }}</OrbitButton>
    </CounterpartyRow>
  </SC_Panel>
</template>

<script setup lang="ts">
import { shallowRef } from 'vue'
import { ArrowDownLeft, ArrowUpRight, History, RefreshCw } from '@lucide/vue'
import { useWalletHistory, type HistoryRow } from '@/features/money/use-wallet-history'
import { formatPkoinAmount } from '@/helpers/common/pkoin-formatter'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import TransactionDetails from './transaction-details.vue'
import { SC_Panel, SC_Details } from './wallet.styled'
import { formatPkoin } from '@/helpers/paid-subscription/format'
const props = defineProps<{ payoutsOnly?: boolean }>()
const {
  latestPayout,
  loadedSatoshis,
  t,
  rows,
  loading,
  error,
  hasMore,
  loadPage,
  counterpartyLabel,
  now,
  formatAbsTime,
  formatRelTime,
} = useWalletHistory(props.payoutsOnly)
const selected = shallowRef<HistoryRow>()
function open(event: MouseEvent, row: HistoryRow) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  selected.value = row
}
</script>
<template>
  <SC_Panel data-testid="wallet-history">
    <div class="heading">
      <h2>
        <History :size="19" />{{ t(payoutsOnly ? 'monetization.payouts' : 'wallet.tabHistory') }}
      </h2>
      <OrbitButton
        variant="ghost"
        :icon-label="t('postCard.refresh')"
        :disabled="loading"
        @click="loadPage(true)"
        ><RefreshCw :size="18"
      /></OrbitButton>
    </div>
    <template v-if="payoutsOnly">
      <div class="split" v-if="latestPayout">
        <button
          type="button"
          class="payout"
          data-testid="latest-payout"
          @click="selected = latestPayout"
        >
          <small>{{ t('monetization.latestPayout') }}</small>
          <strong>{{ formatPkoinAmount(latestPayout.amount, 8) }} PKOIN</strong>
          <small>{{ formatAbsTime(latestPayout.tx.nTime) }}</small>
        </button>
        <div class="payout" data-testid="payout-total">
          <small>{{ t('monetization.loaded', { count: rows.length }) }}</small>
          <strong>{{ formatPkoin(loadedSatoshis) }} PKOIN</strong>
        </div>
      </div>
      <small>{{ t('monetization.marker') }}</small>
    </template>
    <small v-else>{{ t('wallet.history.hint') }}</small>
    <OrbitSkeleton v-if="loading && !rows.length" :rows="4" />
    <small v-if="!loading && !rows.length && !hasMore && !error">{{
      t(payoutsOnly ? 'monetization.noPayouts' : 'wallet.history.empty')
    }}</small>
    <RouterLink
      custom
      v-slot="{ href }"
      :to="{ name: 'explorer-tx', params: { txid: row.tx.txid } }"
      v-for="row in rows"
      :key="row.tx.txid"
      ><a
        class="activity item"
        :href="href"
        @click="open($event, row)"
        :data-direction="row.direction"
      >
        <component :is="row.direction === 'in' ? ArrowDownLeft : ArrowUpRight" :size="19" />
        <div>
          <b>{{ t(row.direction === 'in' ? 'wallet.history.received' : 'wallet.history.sent') }}</b>
          <small v-if="row.semantic">{{ t('wallet.history.semantic.' + row.semantic) }}</small>
          <small v-if="row.counterparties.length">{{ counterpartyLabel(row) }}</small>
        </div>
        <div>
          <strong
            >{{ row.direction === 'in' ? '+' : '-'
            }}{{ formatPkoinAmount(row.amount, 8) }} PKOIN</strong
          >
          <small :title="formatAbsTime(row.tx.nTime)">{{ formatRelTime(row.tx.nTime, now) }}</small>
        </div>
      </a></RouterLink
    >
    <small v-if="error" role="alert">{{ t('wallet.history.error') }}</small>
    <OrbitButton
      v-if="hasMore && (rows.length || !loading)"
      :busy="loading"
      variant="soft"
      @click="loadPage()"
      >{{ t(error ? 'messenger.history.retry' : 'wallet.history.loadMore') }}</OrbitButton
    >
  </SC_Panel>
  <OrbitDialog
    v-if="selected"
    :open="true"
    placement="editor"
    :title="t('chainInfo.title')"
    @update:open="selected = undefined"
  >
    <SC_Details>
      <strong
        >{{ t(selected.direction === 'in' ? 'wallet.history.received' : 'wallet.history.sent') }}
        {{ formatPkoinAmount(selected.amount, 8) }} PKOIN</strong
      >
      <span v-if="selected.semantic">{{ t('wallet.history.semantic.' + selected.semantic) }}</span>
      <small>{{ formatAbsTime(selected.tx.nTime) }}</small>
      <TransactionDetails :key="selected.tx.txid" :entry="selected.tx" />
    </SC_Details>
  </OrbitDialog>
</template>

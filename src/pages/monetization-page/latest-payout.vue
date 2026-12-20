<script setup lang="ts">
import { Button, Spin } from '@/components'
import { useWalletHistory } from '@/features/money/use-wallet-history'
import { formatPkoin, formatPkoinAmount } from '@/helpers/common/pkoin-formatter'
import { SC_Card, SC_CardText, SC_InlineLink, SC_SectionTitle } from './monetization-page.styled'
import { SC_PayoutHeader, SC_PayoutSummary, SC_PayoutList } from './payouts.styled'

const {
  t,
  rows,
  latestPayout,
  loadedSatoshis,
  loading,
  error,
  hasMore,
  loadPage,
  formatAbsTime,
  counterpartyLabel,
} = useWalletHistory(true)
</script>

<template>
  <SC_Card data-testid="payout-history">
    <SC_PayoutHeader>
      <SC_SectionTitle>{{ t('monetization.payouts') }}</SC_SectionTitle>
      <Button size="small" :disabled="loading" @click="loadPage(true)">{{
        t('postCard.refresh')
      }}</Button>
    </SC_PayoutHeader>
    <SC_PayoutSummary v-if="latestPayout">
      <SC_InlineLink
        data-testid="latest-payout"
        :to="{ name: 'explorer-tx', params: { txid: latestPayout.tx.txid } }"
      >
        <span>{{ t('monetization.latestPayout') }}</span>
        <strong>{{ formatPkoinAmount(latestPayout.amount, 8) }} PKOIN</strong>
        <span>{{ formatAbsTime(latestPayout.tx.nTime) }}</span>
      </SC_InlineLink>
      <div data-testid="payout-total">
        <span>{{ t('monetization.loaded', { count: rows.length }) }}</span>
        <strong>{{ formatPkoin(loadedSatoshis, 8) }} PKOIN</strong>
      </div>
    </SC_PayoutSummary>
    <SC_CardText>{{ t('monetization.marker') }}</SC_CardText>
    <SC_PayoutList v-if="rows.length">
      <li v-for="row in rows" :key="row.tx.txid">
        <RouterLink :to="{ name: 'explorer-tx', params: { txid: row.tx.txid } }">
          <span>
            {{ formatAbsTime(row.tx.nTime) }}
            <small v-if="row.counterparties.length">{{ counterpartyLabel(row) }}</small>
          </span>
          <strong>+{{ formatPkoinAmount(row.amount, 8) }} PKOIN</strong>
        </RouterLink>
      </li>
    </SC_PayoutList>
    <Spin v-if="loading" size="small" />
    <template v-else-if="hasMore">
      <SC_CardText v-if="error" role="alert">{{ t('wallet.history.error') }}</SC_CardText>
      <Button @click="loadPage()">{{
        t(error ? 'messenger.history.retry' : 'wallet.history.loadMore')
      }}</Button>
    </template>
    <SC_CardText v-else-if="!rows.length">{{ t('monetization.noPayouts') }}</SC_CardText>
  </SC_Card>
</template>

<template>
  <div>
    <SC_HistoryHint>{{ t('wallet.history.hint') }}</SC_HistoryHint>

    <div v-if="loading && !rows.length">
      <SC_HistoryEmpty>{{ t('wallet.history.loading') }}</SC_HistoryEmpty>
    </div>

    <SC_HistoryError v-else-if="error">
      {{ t('wallet.history.error') }}
      <SC_LoadMoreBtn type="button" @click="loadPage(false)">{{
        t('messenger.history.retry')
      }}</SC_LoadMoreBtn>
    </SC_HistoryError>

    <SC_HistoryEmpty v-else-if="!rows.length && !hasMore">
      {{ t('wallet.history.empty') }}
    </SC_HistoryEmpty>

    <SC_History v-else>
      <RouterLink
        v-for="row in rows"
        :key="row.tx.txid"
        v-slot="{ href, navigate }"
        custom
        :to="{ name: 'explorer-tx', params: { txid: row.tx.txid } }"
      >
        <SC_HistoryRow :href="href" @click="openTx($event, row.tx.txid, navigate)">
          <SC_DirIcon :class="row.direction">
            <ArrowDownOutlined v-if="row.direction === 'in'" />
            <ArrowUpOutlined v-else />
          </SC_DirIcon>

          <SC_HistoryMid>
            <SC_HistoryDirLabel>
              {{ row.direction === 'in' ? t('wallet.history.received') : t('wallet.history.sent') }}
              <SC_TxBadge v-if="row.semantic" :class="row.semantic">
                {{ t('wallet.history.semantic.' + row.semantic) }}
              </SC_TxBadge>
            </SC_HistoryDirLabel>
            <SC_HistoryCounterparty v-if="row.counterparties.length">
              {{ counterpartyLabel(row) }}
            </SC_HistoryCounterparty>
          </SC_HistoryMid>

          <SC_HistoryAmount :class="row.direction">
            {{ row.direction === 'in' ? '+' : '−' }}{{ formatPkoinAmount(row.amount, 8) }} PKOIN
          </SC_HistoryAmount>

          <SC_HistoryTime :title="formatAbsTime(row.tx.nTime)">
            {{ formatRelTime(row.tx.nTime, now) }}
          </SC_HistoryTime>
        </SC_HistoryRow>
      </RouterLink>

      <SC_LoadMoreFooter v-if="hasMore">
        <SC_LoadMoreBtn type="button" :disabled="loading" @click="loadPage(false)">
          {{ loading ? t('wallet.history.loading') : t('wallet.history.loadMore') }}
        </SC_LoadMoreBtn>
      </SC_LoadMoreFooter>
    </SC_History>
  </div>
</template>

<script setup lang="ts">
import { useWalletHistory } from '@/features/money/use-wallet-history'
import { RouterLink } from 'vue-router'
import { ArrowDownOutlined, ArrowUpOutlined } from '@/components/icons'
import { useChainInfoStore } from '@/stores/chain-info-store'
import { formatPkoinAmount } from '@/helpers/common/pkoin-formatter'
import {
  SC_History,
  SC_HistoryHint,
  SC_HistoryRow,
  SC_DirIcon,
  SC_HistoryMid,
  SC_HistoryDirLabel,
  SC_TxBadge,
  SC_HistoryCounterparty,
  SC_HistoryAmount,
  SC_HistoryTime,
  SC_HistoryEmpty,
  SC_HistoryError,
  SC_LoadMoreFooter,
  SC_LoadMoreBtn,
} from './wallet-history.styled'

const {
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
} = useWalletHistory()
/**
 * Операция открывается в модалке «В блокчейне»: закрыл — и история на том
 * же месте, без перезагрузки. С модификатором — сразу в эксплорере.
 */
function openTx(e: MouseEvent, txid: string, navigate: (e?: MouseEvent) => unknown): void {
  if (e.metaKey || e.ctrlKey || e.shiftKey) {
    void navigate(e)
    return
  }
  e.preventDefault()
  useChainInfoStore().open({ kind: 'tx', txid })
}
</script>

<script setup lang="ts">
import { ArrowUpRight } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import type { Transaction } from '@/types/rpc-responses/get-transactions'
import { formatExplorerPkoin } from '@/features/explorer/format-explorer'
import { actionForTxType, labelForTxType } from '@/features/explorer/tx-type-labels'
import { formatTimeAgo, formatDateTimeExact } from '@/helpers/common/date-formatter'
import HashValue from './hash-value.vue'
defineProps<{ rows: Transaction[]; detailed: boolean; now: number }>()
const { t } = useI18n()
function sum(tx: Transaction) {
  return (tx.vout ?? []).reduce((n, v) => n + (v.value ?? 0), 0)
}
</script>
<template>
  <div class="entries" v-if="rows.length">
    <div class="entry" v-for="tx in rows" :key="tx.txid">
      <RouterLink class="line" :to="{ name: 'explorer-tx', params: { txid: tx.txid } }"
        ><ArrowUpRight :size="16" />{{
          detailed ? labelForTxType(tx.type) : actionForTxType(tx.type)
        }}<small v-if="detailed">({{ tx.type }})</small></RouterLink
      >
      <small v-if="tx.nTime" :title="formatDateTimeExact(tx.nTime)">{{
        formatTimeAgo(tx.nTime, now)
      }}</small>
      <HashValue v-if="detailed" kind="tx" :value="tx.txid" />
      <b v-if="detailed && sum(tx) > 0" :title="t('explorerPage.txIoHeaderVout')"
        >{{ formatExplorerPkoin(sum(tx)) }} PKOIN</b
      >
    </div>
  </div>
  <small v-else>{{ t('explorerPage.blockTxEmpty') }}</small>
</template>
